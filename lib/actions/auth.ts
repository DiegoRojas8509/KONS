"use server"

import { redirect } from "next/navigation"

import { homePathForRole } from "@/lib/auth/roles"
import { safeNextPath } from "@/lib/auth/safe-next"
import { createClient } from "@/lib/supabase/server"
import { loginSchema, type LoginInput } from "@/lib/validations/auth"

export type AuthActionResult = { error: string }

export async function signIn(input: LoginInput, next?: string): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error || !data.user) {
    return { error: "Correo o contraseña incorrectos." }
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single()
  redirect(safeNextPath(next) ?? homePathForRole(profile?.role))
}

export async function signOut(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/")
}
