"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"

import { safeNextPath } from "@/lib/auth/safe-next"

type Kind = "artista" | "cliente"
type Props = { page: "login" | "artista-signup" | "cliente-signup" }

const LABELS: Record<Kind, string> = { artista: "Artista", cliente: "Quiero rentar" }

// Which kind of account the visitor is dealing with. Every access screen shows the same two choices.
export function useAccessKind(page: Props["page"]): { kind: Kind; next: string | null } {
  const params = useSearchParams()
  const next = safeNextPath(params.get("next"))
  if (page === "artista-signup") return { kind: "artista", next }
  if (page === "cliente-signup") return { kind: "cliente", next }
  const como = params.get("como")
  return { kind: como === "artista" || como === "cliente" ? como : next ? "cliente" : "artista", next }
}

export function AuthTabs({ page }: Props) {
  const { kind, next } = useAccessKind(page)
  const query = (extra: Record<string, string>) => {
    const q = new URLSearchParams(extra)
    if (next) q.set("next", next)
    const s = q.toString()
    return s ? `?${s}` : ""
  }
  const href = (target: Kind) => {
    if (page === "login") return `/login${query({ como: target })}`
    return target === "artista" ? "/registro" : `/crear-cuenta${query({})}`
  }

  return (
    <nav aria-label="Tipo de cuenta" className="flex gap-6 border-b border-border">
      {(["artista", "cliente"] as const).map((target) => (
        <Link
          key={target}
          href={href(target)}
          aria-current={target === kind ? "page" : undefined}
          className={`-mb-px border-b-2 pb-2 font-mono text-xs uppercase tracking-[0.14em] ${
            target === kind ? "border-ink text-ink" : "border-transparent text-ink-muted hover:text-ink"
          }`}
        >
          {LABELS[target]}
        </Link>
      ))}
    </nav>
  )
}
