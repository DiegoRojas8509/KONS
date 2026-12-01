"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useState } from "react"
import { useForm } from "react-hook-form"

import { useAccessKind } from "@/components/auth/auth-tabs"
import { Field } from "@/components/auth/form-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { signUpClient } from "@/lib/actions/client-account"
import { clientSignupSchema, type ClientSignupInput } from "@/lib/validations/auth"

export function ClientSignupForm() {
  const { next } = useAccessKind("cliente-signup")
  const [serverError, setServerError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ClientSignupInput>({ resolver: zodResolver(clientSignupSchema) })
  const loginHref = `/login?como=cliente${next ? `&next=${encodeURIComponent(next)}` : ""}`

  async function onSubmit(values: ClientSignupInput) {
    setServerError(null)
    // On success with an active session the action redirects; otherwise it returns a message or an error.
    const result = await signUpClient(values, next ?? undefined)
    if ("error" in result) setServerError(result.error)
    else setNotice(result.message)
  }

  if (notice) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <p>{notice}</p>
        <Link href={loginHref} className="text-sm underline underline-offset-4">
          Ir a iniciar sesión
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
      <Field id="fullName" label="Nombre" error={errors.fullName?.message}>
        <Input id="fullName" autoComplete="name" aria-invalid={!!errors.fullName} {...register("fullName")} />
      </Field>
      <Field id="email" label="Correo" error={errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
      </Field>
      <Field id="password" label="Contraseña" error={errors.password?.message}>
        <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
      </Field>
      {serverError && (
        <p role="alert" className="text-sm text-destructive">
          {serverError}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Creando…" : "Crear cuenta"}
      </Button>
      <p className="text-sm text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link href={loginHref} className="underline underline-offset-4">
          Entrar
        </Link>
      </p>
    </form>
  )
}
