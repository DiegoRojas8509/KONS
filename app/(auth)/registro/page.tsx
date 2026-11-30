import type { Metadata } from "next"
import { Suspense } from "react"

import { SignupForm } from "@/components/auth/signup-form"
import { Wordmark } from "@/components/site/wordmark"

export const metadata: Metadata = { title: "Soy artista · KONS" }

export default function RegisterPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-12 px-6 py-12">
      <div className="flex flex-col gap-10">
        <Wordmark className="text-6xl" />
        <h1 className="text-2xl font-semibold tracking-tight">Soy artista</h1>
      </div>
      {/* useFieldArray generates random row ids, so the form renders per request, not at prerender. */}
      <Suspense>
        <SignupForm />
      </Suspense>
    </main>
  )
}
