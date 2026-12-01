import { NextResponse, type NextRequest } from "next/server"

import { homePathForRole } from "@/lib/auth/roles"
import { safeNextPath } from "@/lib/auth/safe-next"
import { createClient } from "@/lib/supabase/server"

// Landing point of the email-confirmation link: exchanges the code for a session, then goes to `next` (internal
// paths only) or to the role's home (artists /artista, operators /operador via proxy.ts, renters the public home).
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl
  const code = searchParams.get("code")

  if (code) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle()
      return NextResponse.redirect(new URL(safeNextPath(searchParams.get("next")) ?? homePathForRole(profile?.role), origin))
    }
  }
  return NextResponse.redirect(new URL("/login?error=confirmacion", origin))
}
