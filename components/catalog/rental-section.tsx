import Link from "next/link"

import { RentalRequestForm } from "@/components/catalog/rental-request-form"
import { buttonVariants } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/server"

// Renting needs an account: signed-out visitors get the two ways in (both come back to this collection),
// signed-in ones get the short form with their name and e-mail already filled from the account.
export async function RentalSection({ collectionId, monthlyPrice, slug }: { collectionId: string; monthlyPrice: number; slug: string }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    const next = encodeURIComponent(`/catalogo/${slug}`)
    return (
      <section aria-labelledby="rent-gate-title" className="flex flex-col gap-4 border border-ink p-5">
        <h2 id="rent-gate-title" className="font-mono text-xs uppercase tracking-[0.14em]">
          Entra para solicitar
        </h2>
        <div className="flex flex-wrap gap-3">
          <Link href={`/login?como=cliente&next=${next}`} className={buttonVariants({ size: "lg" })}>
            Entrar
          </Link>
          <Link href={`/crear-cuenta?next=${next}`} className={buttonVariants({ variant: "outline", size: "lg" })}>
            Crear cuenta
          </Link>
        </div>
      </section>
    )
  }

  const { data: profile } = await supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle()
  const email = profile?.email ?? user.email ?? ""
  return <RentalRequestForm collectionId={collectionId} monthlyPrice={monthlyPrice} account={{ name: profile?.full_name || email.split("@")[0], email }} />
}
