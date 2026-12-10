import { Check, Clock, Minus, X } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { PLANS, RENTAL_STATUS_LABELS } from "@/lib/constants/plans"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = { title: "Mis rentas · KONS" }

const dateFormat = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "UTC" })
const formatDay = (day: string) => dateFormat.format(new Date(`${day}T00:00:00Z`))

// The renter reads "pending" as their request being in progress; the operator keeps "En revisión".
const STATUS = {
  pending: { label: "En proceso", Icon: Clock },
  confirmed: { label: RENTAL_STATUS_LABELS.confirmed, Icon: Check },
  declined: { label: RENTAL_STATUS_LABELS.declined, Icon: X },
  cancelled: { label: RENTAL_STATUS_LABELS.cancelled, Icon: Minus },
} as const

// Read only: the account's own requests, the ones in progress first (ordered by the database).
async function Requests() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect("/login?como=cliente&next=/mis-rentas")

  const { data, error } = await supabase.rpc("my_rental_requests")
  if (error) return <p role="alert">No pudimos cargar tus rentas.</p>
  if (data.length === 0) {
    return (
      <Link href="/catalogo" className="font-mono text-xs uppercase tracking-[0.14em] underline underline-offset-8">
        Ver colecciones
      </Link>
    )
  }

  return (
    <ul className="flex flex-col border-t border-ink">
      {data.map((r) => {
        const { label, Icon } = STATUS[r.status]
        return (
          <li key={r.folio} className="flex flex-col gap-3 border-b border-border py-6">
            <p className="flex items-center justify-between gap-4 font-mono text-xs uppercase tracking-[0.14em]">
              <span className="text-ink-muted">{r.folio}</span>
              <span className={`flex items-center gap-2 ${r.status === "pending" ? "text-brand" : ""}`}>
                <Icon aria-hidden className="size-4" />
                {label}
              </span>
            </p>
            <h2 className="font-display text-3xl uppercase leading-none">
              {r.collection_published ? (
                <Link href={`/catalogo/${r.collection_slug}`} className="underline-offset-8 hover:underline">
                  {r.collection_title}
                </Link>
              ) : (
                r.collection_title
              )}
            </h2>
            <p className="font-mono text-xs uppercase tracking-[0.1em] text-ink-muted">
              {PLANS[r.plan].label} · {formatDay(r.start_date)} — {formatDay(r.end_date)}
            </p>
            {r.review_notes && <p className="text-sm">{r.review_notes}</p>}
          </li>
        )
      })}
    </ul>
  )
}

export default function MyRentalsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 py-10 sm:px-8 lg:py-16">
      <h1 className="font-display text-5xl uppercase leading-[0.95] sm:text-6xl">Mis rentas</h1>
      <Suspense fallback={<p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">Cargando…</p>}>
        <Requests />
      </Suspense>
    </main>
  )
}
