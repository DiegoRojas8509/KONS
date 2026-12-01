"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import type { ActionResult } from "@/lib/actions/artist"
import { getCurrentArtist } from "@/lib/data/artist"
import { createClient } from "@/lib/supabase/server"
import { insertWithUniqueSlug } from "@/lib/supabase/unique-slug"
import { galleryIdSchema, gallerySchema, type GalleryInput } from "@/lib/validations/gallery"

export async function createGallery(input: GalleryInput): Promise<ActionResult> {
  const parsed = gallerySchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." }

  const artist = await getCurrentArtist()
  if (!artist || artist.status === "rejected") return { error: "Tu cuenta no puede crear galerías." }

  const supabase = await createClient()
  const result = await insertWithUniqueSlug(parsed.data.title, (slug) =>
    supabase
      .from("galleries")
      .insert({ artist_id: artist.id, title: parsed.data.title, description: parsed.data.description || null, slug })
      .select("id")
      .single(),
  )
  if ("failure" in result) {
    return result.failure === "collision"
      ? { error: "No pudimos generar una dirección única para la galería. Cambia el título e inténtalo de nuevo." }
      : { error: "No pudimos crear la galería. Inténtalo de nuevo." }
  }
  revalidatePath("/artista/galerias")
  redirect("/artista/galerias")
}

export async function updateGallery(id: string, input: GalleryInput): Promise<ActionResult> {
  const parsedId = galleryIdSchema.safeParse(id)
  const parsed = gallerySchema.safeParse(input)
  if (!parsedId.success) return { error: "Galería no válida." }
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." }

  // RLS restricts the update to galleries of the signed-in active artist; the slug stays stable.
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("galleries")
    .update({ title: parsed.data.title, description: parsed.data.description || null })
    .eq("id", parsedId.data)
    .select("id")
  if (error || !data?.length) return { error: "No pudimos guardar los cambios." }

  revalidatePath("/artista/galerias")
  return { message: "Galería guardada." }
}
