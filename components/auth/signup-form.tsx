"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useState, type ReactNode } from "react"
import { useFieldArray, useForm } from "react-hook-form"

import { SignupArtworkRow } from "@/components/auth/signup-artwork-row"
import { SectionHeader } from "@/components/site/section-header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { registerArtist } from "@/lib/actions/register-artist"
import { toWebp } from "@/lib/client/upload-artwork-images"
import { EMPTY_SIGNUP_ARTWORK, MAX_SIGNUP_ARTWORKS, MAX_SIGNUP_UPLOAD_BYTES, signupSchema, type SignupInput } from "@/lib/validations/signup"

const DEFAULTS: SignupInput = {
  displayName: "",
  fullName: "",
  email: "",
  password: "",
  city: "",
  bio: "",
  statement: "",
  instagram: "",
  portfolioUrl: "",
  gallery: { title: "", description: "" },
  artworks: [EMPTY_SIGNUP_ARTWORK],
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

// One-step artist signup: account, profile, gallery and artworks in a single submit.
export function SignupForm() {
  const [serverError, setServerError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // Photos live outside RHF (File objects), keyed by the field-array item id so removing a row keeps the rest aligned.
  const [images, setImages] = useState<Record<string, File | null>>({})
  const [missingImages, setMissingImages] = useState(false)
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({ resolver: zodResolver(signupSchema), defaultValues: DEFAULTS })
  const { fields, append, remove } = useFieldArray({ control, name: "artworks" })

  const hasAllImages = () => fields.every((f) => images[f.id])

  async function onSubmit(values: SignupInput) {
    setServerError(null)
    setMissingImages(!hasAllImages())
    if (!hasAllImages()) return
    const picked = fields.map((f) => images[f.id] as File)

    const formData = new FormData()
    formData.set("payload", JSON.stringify(values))
    const optimized = await Promise.all(picked.map((file) => toWebp(file)))
    if (optimized.reduce((total, file) => total + file.size, 0) > MAX_SIGNUP_UPLOAD_BYTES) {
      setServerError("Las fotos pesan demasiado juntas. Sube menos obras ahora y agrega el resto desde tu panel.")
      return
    }
    optimized.forEach((file, i) => formData.set(`image_${i}`, file))

    // On success with an active session the action redirects; otherwise it returns a message or an error.
    const result = await registerArtist(formData)
    if ("error" in result) setServerError(result.error)
    else setNotice(result.message)
  }

  if (notice) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <p>{notice}</p>
        <Link href="/login" className="text-sm underline underline-offset-4">
          Ir a iniciar sesión
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit, () => setMissingImages(!hasAllImages()))} className="flex flex-col gap-12" noValidate>
      <section className="flex flex-col gap-5">
        <SectionHeader title="01 Tú" />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="displayName" label="Nombre artístico" error={errors.displayName?.message}>
            <Input id="displayName" aria-invalid={!!errors.displayName} {...register("displayName")} />
          </Field>
          <Field id="fullName" label="Nombre completo (opcional)" error={errors.fullName?.message}>
            <Input id="fullName" autoComplete="name" aria-invalid={!!errors.fullName} {...register("fullName")} />
          </Field>
          <Field id="email" label="Correo" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
          </Field>
          <Field id="password" label="Contraseña" error={errors.password?.message}>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              aria-invalid={!!errors.password}
              {...register("password")}
            />
          </Field>
          <Field id="city" label="Ciudad" error={errors.city?.message}>
            <Input id="city" aria-invalid={!!errors.city} {...register("city")} />
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-5">
        <SectionHeader title="02 Sobre ti" />
        <Field id="bio" label="Bio" error={errors.bio?.message}>
          <Textarea id="bio" rows={4} aria-invalid={!!errors.bio} {...register("bio")} />
        </Field>
        <Field id="statement" label="Declaración artística" error={errors.statement?.message}>
          <Textarea id="statement" rows={4} aria-invalid={!!errors.statement} {...register("statement")} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="instagram" label="Instagram" error={errors.instagram?.message}>
            <Input id="instagram" placeholder="@tuusuario" aria-invalid={!!errors.instagram} {...register("instagram")} />
          </Field>
          <Field id="portfolioUrl" label="Portafolio" error={errors.portfolioUrl?.message}>
            <Input
              id="portfolioUrl"
              type="url"
              placeholder="https://"
              aria-invalid={!!errors.portfolioUrl}
              {...register("portfolioUrl")}
            />
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-5">
        <SectionHeader title="03 Galería" />
        <Field id="galleryTitle" label="Título" error={errors.gallery?.title?.message}>
          <Input id="galleryTitle" aria-invalid={!!errors.gallery?.title} {...register("gallery.title")} />
        </Field>
        <Field id="galleryDescription" label="Descripción" error={errors.gallery?.description?.message}>
          <Textarea
            id="galleryDescription"
            rows={3}
            aria-invalid={!!errors.gallery?.description}
            {...register("gallery.description")}
          />
        </Field>
      </section>

      <section className="flex flex-col gap-6">
        <SectionHeader title="04 Obras" count={fields.length} />
        {fields.map((field, index) => (
          <SignupArtworkRow
            key={field.id}
            index={index}
            register={register}
            errors={errors.artworks}
            image={images[field.id] ?? null}
            imageError={missingImages && !images[field.id]}
            onImage={(file) => setImages((prev) => ({ ...prev, [field.id]: file }))}
            onRemove={fields.length > 1 ? () => remove(index) : null}
          />
        ))}
        {fields.length < MAX_SIGNUP_ARTWORKS && (
          <div>
            <Button type="button" variant="outline" onClick={() => append(EMPTY_SIGNUP_ARTWORK)}>
              + Otra obra
            </Button>
          </div>
        )}
      </section>

      {serverError && (
        <p role="alert" className="text-sm text-destructive">
          {serverError}
        </p>
      )}
      <div className="flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/login" className="text-sm underline underline-offset-4">
          Ya tengo cuenta
        </Link>
        <Button type="submit" size="lg" disabled={isSubmitting}>
          {isSubmitting ? "Enviando…" : "Enviar a revisión"}
        </Button>
      </div>
    </form>
  )
}
