import { createClient } from "@/lib/supabase/server"
import type { Tables } from "@/lib/supabase/database.types"

// Everything here relies on the operator-wide SELECT policies; non-operators simply get empty results.

export type InboxOptions = { q?: string; order: "asc" | "desc" }

export type PendingArtist = {
  id: string
  display_name: string
  city: string | null
  created_at: string
  email: string | null
}

export type PendingArtwork = {
  id: string
  title: string
  width_cm: number
  height_cm: number
  monthly_rent: number
  created_at: string
  artist_name: string
}

// Keeps user text from acting as ilike wildcards.
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

export async function listPendingArtists({ q, order }: InboxOptions): Promise<PendingArtist[]> {
  const supabase = await createClient()
  let query = supabase
    .from("artists")
    .select("id, display_name, city, created_at, profiles!artists_profile_id_fkey(email)")
    .eq("status", "pending")
  if (q) query = query.ilike("display_name", likePattern(q))
  const { data } = await query.order("created_at", { ascending: order === "asc" })
  return (data ?? []).map((a) => ({
    id: a.id,
    display_name: a.display_name,
    city: a.city,
    created_at: a.created_at,
    email: a.profiles?.email ?? null,
  }))
}

export async function listPendingArtworks({ q, order }: InboxOptions): Promise<PendingArtwork[]> {
  const supabase = await createClient()
  let query = supabase
    .from("artworks")
    .select("id, title, width_cm, height_cm, monthly_rent, created_at, artists!inner(display_name, status)")
    .eq("status", "pending_review")
    // Works of a rejected artist cannot be approved: keep them out of the inbox.
    .neq("artists.status", "rejected")
  if (q) query = query.ilike("title", likePattern(q))
  const { data } = await query.order("created_at", { ascending: order === "asc" })
  return (data ?? []).map((w) => ({
    id: w.id,
    title: w.title,
    width_cm: w.width_cm,
    height_cm: w.height_cm,
    monthly_rent: w.monthly_rent,
    created_at: w.created_at,
    artist_name: w.artists?.display_name ?? "—",
  }))
}

export async function countPending(): Promise<{ artists: number; artworks: number }> {
  const supabase = await createClient()
  const [artists, artworks] = await Promise.all([
    supabase.from("artists").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase
      .from("artworks")
      .select("id, artists!inner(status)", { count: "exact", head: true })
      .eq("status", "pending_review")
      .neq("artists.status", "rejected"),
  ])
  return { artists: artists.count ?? 0, artworks: artworks.count ?? 0 }
}

export type ArtistForReview = Pick<
  Tables<"artists">,
  "id" | "display_name" | "bio" | "statement" | "city" | "instagram" | "portfolio_url" | "status" | "created_at"
> & { email: string | null; full_name: string | null }

export async function getArtistForReview(id: string): Promise<ArtistForReview | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("artists")
    .select(
      "id, display_name, bio, statement, city, instagram, portfolio_url, status, created_at, profiles!artists_profile_id_fkey(email, full_name)",
    )
    .eq("id", id)
    .maybeSingle()
  if (!data) return null
  const { profiles, ...artist } = data
  return { ...artist, email: profiles?.email ?? null, full_name: profiles?.full_name ?? null }
}

export type ArtworkForReview = Pick<
  Tables<"artworks">,
  | "id"
  | "title"
  | "technique"
  | "year"
  | "width_cm"
  | "height_cm"
  | "depth_cm"
  | "orientation"
  | "dominant_palette"
  | "recommended_spaces"
  | "monthly_rent"
  | "sale_price"
  | "status"
  | "created_at"
> & { artist_id: string; artist_name: string; artist_status: Tables<"artists">["status"] | null }

export async function getArtworkForReview(id: string): Promise<ArtworkForReview | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("artworks")
    .select(
      "id, title, technique, year, width_cm, height_cm, depth_cm, orientation, dominant_palette, recommended_spaces, monthly_rent, sale_price, status, created_at, artist_id, artists(display_name, status)",
    )
    .eq("id", id)
    .maybeSingle()
  if (!data) return null
  const { artists, ...artwork } = data
  return { ...artwork, artist_name: artists?.display_name ?? "—", artist_status: artists?.status ?? null }
}

export type ArtistArtwork = Pick<Tables<"artworks">, "id" | "title" | "status">

// Everything an artist sent (signup brings several works at once), so the operator reviews it in one pass.
export async function listArtistArtworks(artistId: string): Promise<ArtistArtwork[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("artworks")
    .select("id, title, status")
    .eq("artist_id", artistId)
    .order("created_at", { ascending: true })
  return data ?? []
}

export type ReviewLog = Pick<Tables<"review_logs">, "id" | "decision" | "notes" | "created_at">

export async function listReviewLogs(entityType: "artist" | "artwork", entityId: string): Promise<ReviewLog[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("review_logs")
    .select("id, decision, notes, created_at")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false })
  return data ?? []
}
