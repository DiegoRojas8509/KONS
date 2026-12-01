"use server"

import { redirect } from "next/navigation"

import { safeNextPath } from "@/lib/auth/safe-next"
import { signUpWithEmail } from "@/lib/auth/sign-up"
import { createClient } from "@/lib/supabase/server"
import { clientSignupSchema, type ClientSignupInput } from "@/lib/validations/auth"

// Light account for people who rent art: name, e-mail, password. The signup trigger turns account_type 'client' into
// a 'client' profile with no artist row. Only signing up for a rental needs this; there is no client portal.
export async function signUpClient(input: ClientSignupInput, next?: string): Promise<{ error: string } | { message: string }> {
  const parsed = clientSignupSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." }

  const safeNext = safeNextPath(next)
  const result = await signUpWithEmail(await createClient(), {
    email: parsed.data.email,
    password: parsed.data.password,
    data: { full_name: parsed.data.fullName, account_type: "client" },
    next: safeNext,
  })
  if ("error" in result) {
    return { error: result.error === "exists" ? "Ese correo ya tiene cuenta." : "No pudimos crear tu cuenta. Inténtalo de nuevo." }
  }
  if (!result.session) return { message: "Revisa tu correo para confirmar tu cuenta." }
  redirect(safeNext ?? "/")
}
