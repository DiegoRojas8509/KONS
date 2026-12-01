"use server"

import { timingSafeEqual } from "node:crypto"
import { redirect } from "next/navigation"
import { z } from "zod"

import { createClient } from "@/lib/supabase/server"

const WRONG = { error: "Contraseña incorrecta." }
// Slows down guessing of the shared demo password.
const FAILURE_DELAY_MS = 800
const wrong = async () => {
  await new Promise((resolve) => setTimeout(resolve, FAILURE_DELAY_MS))
  return WRONG
}
const inputSchema = z.object({ password: z.string().min(1).max(72) })

function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

// Light demo access to the operator area: one shared password (ADMIN_PASSWORD) signs in as a fixed operator account.
// The session is a normal operator session, so RLS stays exactly as it is.
export async function enterAdmin(input: { password: string }): Promise<{ error: string }> {
  const parsed = inputSchema.safeParse(input)
  const expected = process.env.ADMIN_PASSWORD
  const email = process.env.ADMIN_EMAIL
  const accountPassword = process.env.ADMIN_ACCOUNT_PASSWORD
  if (!parsed.success || !expected || !email || !accountPassword || !matches(parsed.data.password, expected)) return wrong()

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: accountPassword })
  if (error || !data.user) return wrong()

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single()
  if (profile?.role !== "operator") {
    await supabase.auth.signOut()
    return wrong()
  }
  redirect("/operador")
}
