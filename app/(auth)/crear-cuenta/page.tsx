import type { Metadata } from "next"
import { Suspense } from "react"

import { AuthTabs } from "@/components/auth/auth-tabs"
import { ClientSignupForm } from "@/components/auth/client-signup-form"
import { Wordmark } from "@/components/site/wordmark"

export const metadata: Metadata = { title: "Crear cuenta · KONS" }

export default function ClientSignupPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-8 px-6 py-12">
      <div className="flex flex-col gap-10">
        <Wordmark className="text-6xl" />
        <h1 className="text-2xl font-semibold tracking-tight">Crear cuenta</h1>
      </div>
      {/* useSearchParams in these needs a Suspense boundary so the page can still be prerendered */}
      <Suspense>
        <AuthTabs page="cliente-signup" />
        <ClientSignupForm />
      </Suspense>
    </main>
  )
}
