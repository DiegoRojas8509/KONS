import Link from "next/link"

import { signOut } from "@/lib/actions/auth"
import { homePathForRole } from "@/lib/auth/roles"
import { createClient } from "@/lib/supabase/server"

export const navLink =
  "font-mono text-[0.68rem] uppercase tracking-[0.12em] text-ink underline-offset-8 hover:underline focus-visible:underline sm:text-xs sm:tracking-[0.14em]"

// Visitor links; also the Suspense fallback while the session is read.
export function GuestNav() {
  return (
    <>
      <Link href="/registro" className={navLink}>
        Soy artista
      </Link>
      <Link href="/login" className={navLink}>
        Entrar
      </Link>
    </>
  )
}

// Reads the session (cookies), so it must render inside <Suspense>.
export async function AccountNav() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return <GuestNav />

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
  return (
    <>
      {/* Renters have no panel: they request collections and check on those requests. */}
      {profile?.role === "client" ? (
        <Link href="/mis-rentas" className={navLink}>
          Mis rentas
        </Link>
      ) : (
        <Link href={homePathForRole(profile?.role)} className={navLink}>
          Mi panel
        </Link>
      )}
      <form action={signOut}>
        <button type="submit" className={`${navLink} cursor-pointer`}>
          Salir
        </button>
      </form>
    </>
  )
}
