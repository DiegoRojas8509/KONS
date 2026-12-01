import "server-only"

import type { Session, User } from "@supabase/supabase-js"
import { headers } from "next/headers"

import { createClient } from "@/lib/supabase/server"

type Supabase = Awaited<ReturnType<typeof createClient>>

export type SignUpOutcome = { error: "exists" | "failed" } | { user: User; session: Session | null }

// Shared by the artist and renter signups. `next` rides along in the confirmation link so a renter lands back
// where they started. The role is never taken from `data`: the DB trigger only reads account_type = 'client'.
export async function signUpWithEmail(
  supabase: Supabase,
  { email, password, data, next }: { email: string; password: string; data: Record<string, string>; next?: string | null },
): Promise<SignUpOutcome> {
  // Prefer the configured site URL; the Origin header is only a fallback for local development.
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (await headers()).get("origin")
  const callback = siteUrl ? `${siteUrl}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}` : undefined
  const { data: result, error } = await supabase.auth.signUp({ email, password, options: { data, emailRedirectTo: callback } })
  // With email confirmation on, an existing e-mail comes back as a user without identities instead of an error.
  if (error?.code === "user_already_exists" || (result.user && result.user.identities?.length === 0)) return { error: "exists" }
  if (error || !result.user) return { error: "failed" }
  return { user: result.user, session: result.session }
}
