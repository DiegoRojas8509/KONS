import { slugify } from "@/lib/validations/gallery"

const UNIQUE_VIOLATION = "23505"
const ATTEMPTS = 5

type InsertResult = { data: { id: string } | null; error: { code?: string } | null }
export type UniqueSlugResult = { id: string } | { failure: "error" | "collision" }

// Slugs are globally unique: try the plain slug, then retry with a short random suffix on collision.
export async function insertWithUniqueSlug(
  title: string,
  tryInsert: (slug: string) => PromiseLike<InsertResult>,
): Promise<UniqueSlugResult> {
  const base = slugify(title)
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`
    const { data, error } = await tryInsert(slug)
    if (!error && data) return { id: data.id }
    if (error?.code !== UNIQUE_VIOLATION) return { failure: "error" }
  }
  return { failure: "collision" }
}
