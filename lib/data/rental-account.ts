import type { createClient } from "@/lib/supabase/server"

type Supabase = Awaited<ReturnType<typeof createClient>>

// Who is asking to rent: the signed-in account's name and e-mail. Both come from the account, never from a form.
export async function getRentalAccount(supabase: Supabase, user: { id: string; email?: string }): Promise<{ name: string; email: string } | null> {
  const { data: profile } = await supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle()
  const email = profile?.email ?? user.email
  if (!email) return null
  return { name: profile?.full_name || email.split("@")[0], email }
}
