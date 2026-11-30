"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { toArtistProfileRow } from "@/lib/validations/artist"
import { parseDecimal, parseMoney } from "@/lib/validations/artwork"
import { IMAGE_EXTENSIONS, MAX_IMAGE_BYTES, storagePathFor, type AllowedImageType } from "@/lib/validations/artwork-images"
import { slugify } from "@/lib/validations/gallery"
import { signupSchema, type SignupInput } from "@/lib/validations/signup"

export type RegisterResult = { error: string } | { message: string }

const BUCKET = "artworks"
const UNIQUE_VIOLATION = "23505"
const GENERIC_ERROR = "No pudimos completar tu registro. Inténtalo de nuevo."

type Admin = ReturnType<typeof createAdminClient>

function isAllowedImage(value: FormDataEntryValue | null): value is File {
  return value instanceof File && value.size > 0 && value.size <= MAX_IMAGE_BYTES && value.type in IMAGE_EXTENSIONS
}

function readPayload(formData: FormData): SignupInput | null {
  const raw = formData.get("payload")
  if (typeof raw !== "string") return null
  try {
    const parsed = signupSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

// Creates the gallery with a globally unique slug (retries with a short suffix on collision).
async function insertGallery(admin: Admin, artistId: string, input: SignupInput["gallery"]): Promise<string> {
  const baseSlug = slugify(input.title)
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? baseSlug : `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`
    const { data, error } = await admin
      .from("galleries")
      .insert({ artist_id: artistId, title: input.title, description: input.description || null, slug })
      .select("id")
      .single()
    if (data) return data.id
    if (error?.code !== UNIQUE_VIOLATION) throw new Error("gallery insert failed")
  }
  throw new Error("gallery slug collision")
}

// Draft -> primary image -> pending_review. The DB trigger refuses review without a primary image, hence the order.
async function insertArtwork(
  admin: Admin,
  artistId: string,
  galleryId: string,
  artwork: SignupInput["artworks"][number],
  image: File,
  uploaded: string[],
): Promise<void> {
  const { data, error } = await admin
    .from("artworks")
    .insert({
      artist_id: artistId,
      gallery_id: galleryId,
      title: artwork.title,
      technique: artwork.technique || null,
      width_cm: parseDecimal(artwork.widthCm) as number,
      height_cm: parseDecimal(artwork.heightCm) as number,
      monthly_rent: parseMoney(artwork.monthlyRent) as number,
    })
    .select("id")
    .single()
  if (error || !data) throw new Error("artwork insert failed")

  const path = storagePathFor(artistId, data.id, image.type as AllowedImageType)
  const upload = await admin.storage.from(BUCKET).upload(path, image, { contentType: image.type })
  if (upload.error) throw new Error("image upload failed")
  uploaded.push(path)

  const { error: imageError } = await admin
    .from("artwork_images")
    .insert({ artwork_id: data.id, storage_path: path, position: 0, is_primary: true })
  if (imageError) throw new Error("image row failed")

  const { error: submitError } = await admin.from("artworks").update({ status: "pending_review" }).eq("id", data.id)
  if (submitError) throw new Error("submit failed")
}

// A failed signup leaves nothing behind: files, image rows, artworks (no cascade from artists), then the auth user
// (cascades to profiles -> artists -> galleries). These rows never reached review, so there is no history to keep.
async function rollback(admin: Admin, userId: string, artistId: string | null, uploaded: string[]): Promise<void> {
  if (uploaded.length > 0) await admin.storage.from(BUCKET).remove(uploaded)
  if (artistId) {
    const { data: works } = await admin.from("artworks").select("id").eq("artist_id", artistId)
    const ids = (works ?? []).map((w) => w.id)
    if (ids.length > 0) {
      await admin.from("artwork_images").delete().in("artwork_id", ids)
      await admin.from("artworks").delete().in("id", ids)
    }
  }
  await admin.auth.admin.deleteUser(userId)
}

// One-step artist signup: account + profile + gallery + artworks with images, all sent to review at once.
export async function registerArtist(formData: FormData): Promise<RegisterResult> {
  const input = readPayload(formData)
  if (!input) return { error: "Revisa los datos del formulario." }

  const images = input.artworks.map((_, i) => formData.get(`image_${i}`))
  if (!images.every(isAllowedImage)) return { error: "Cada obra necesita una foto JPG, PNG o WebP de máximo 5 MB." }

  // Prefer the configured site URL; the Origin header is only a fallback for local development.
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (await headers()).get("origin")
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      // The on_auth_user_created trigger creates the profile (always role 'artist') and a pending artist row.
      data: { full_name: input.fullName || input.displayName, display_name: input.displayName, city: input.city },
      emailRedirectTo: siteUrl ? `${siteUrl}/auth/callback` : undefined,
    },
  })
  // With email confirmation on, an existing email comes back as a user without identities instead of an error.
  if (error?.code === "user_already_exists" || (data.user && data.user.identities?.length === 0)) {
    return { error: "Ese correo ya tiene cuenta." }
  }
  if (error || !data.user) return { error: GENERIC_ERROR }

  const admin = createAdminClient()
  const userId = data.user.id
  const uploaded: string[] = []
  let artistId: string | null = null
  try {
    const { data: artist } = await admin.from("artists").select("id").eq("profile_id", userId).single()
    if (!artist) throw new Error("artist row missing")
    artistId = artist.id

    const { error: profileError } = await admin.from("artists").update(toArtistProfileRow(input)).eq("id", artist.id)
    if (profileError) throw new Error("profile update failed")

    const galleryId = await insertGallery(admin, artist.id, input.gallery)
    for (const [i, artwork] of input.artworks.entries()) {
      await insertArtwork(admin, artist.id, galleryId, artwork, images[i] as File, uploaded)
    }
  } catch {
    if (data.session) await supabase.auth.signOut()
    await rollback(admin, userId, artistId, uploaded)
    return { error: GENERIC_ERROR }
  }

  // With email confirmation enabled Supabase returns no session until the user confirms.
  if (!data.session) return { message: "Revisa tu correo para confirmar tu cuenta." }
  redirect("/artista")
}
