import type { Metadata } from "next"

import { AdminAccessForm } from "@/components/auth/admin-access-form"
import { Wordmark } from "@/components/site/wordmark"

export const metadata: Metadata = { title: "Admin · KONS", robots: { index: false, follow: false } }

export default function AdminAccessPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-8 px-6 py-12">
      <div className="flex flex-col gap-10">
        <Wordmark className="text-6xl" />
        <h1 className="font-mono text-xs uppercase tracking-[0.14em]">Admin</h1>
      </div>
      <AdminAccessForm />
    </main>
  )
}
