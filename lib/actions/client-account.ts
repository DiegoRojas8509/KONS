"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { safeNextPath } from "@/lib/auth/safe-next"
import { createClient } from "@/lib/supabase/server"
import { clientSignupSchema, type ClientSignupInput } from "@/lib/validations/auth"

export type ClientSignupResult = { error: string } | { message: string }

// Light account for people who rent art: name, e-mail, password. The signup trigger turns account_type 'client' into
// a 'client' profile with no artist row. Only signing up for a rental needs this; there is no client portal.
export async function signUpClient(input: ClientSignupInput, next?: string): Promise<ClientSignupResult> {
  const parsed = clientSignupSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." }

  // Prefer the configured site URL; the Origin header is only a fallback for local development.
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (await headers()).get("origin")
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName, account_type: "client" },
      emailRedirectTo: siteUrl ? `${siteUrl}/auth/callback` : undefined,
    },
  })
  // With email confirmation on, an existing e-mail comes back as a user without identities instead of an error.
  if (error?.code === "user_already_exists" || (data.user && data.user.identities?.length === 0)) {
    return { error: "Ese correo ya tiene cuenta." }
  }
  if (error || !data.user) return { error: "No pudimos crear tu cuenta. Inténtalo de nuevo." }

  if (!data.session) return { message: "Revisa tu correo para confirmar tu cuenta." }
  redirect(safeNextPath(next) ?? "/")
}
