"use client"

import { useEffect, useMemo } from "react"
import type { FieldErrors, UseFormRegister } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { SignupInput } from "@/lib/validations/signup"

type Props = {
  index: number
  register: UseFormRegister<SignupInput>
  errors: FieldErrors<SignupInput>["artworks"]
  image: File | null
  imageError: boolean
  onImage: (file: File | null) => void
  onRemove: (() => void) | null
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-sm text-destructive">{message}</p> : null
}

// One artwork in the signup form: a required photo plus the minimal sheet.
export function SignupArtworkRow({ index, register, errors, image, imageError, onImage, onRemove }: Props) {
  const preview = useMemo(() => (image ? URL.createObjectURL(image) : null), [image])
  const rowErrors = errors?.[index]
  const id = (name: string) => `artworks-${index}-${name}`

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  return (
    <fieldset className="grid gap-5 border-t border-border pt-6 sm:grid-cols-[10rem_1fr]">
      <legend className="sr-only">Obra {index + 1}</legend>
      <div className="flex flex-col gap-2">
        <Label htmlFor={id("image")} className="font-mono text-xs uppercase tracking-[0.14em]">
          Obra {String(index + 1).padStart(2, "0")}
        </Label>
        <label
          htmlFor={id("image")}
          className={`relative flex aspect-[4/5] cursor-pointer items-center justify-center overflow-hidden border bg-paper-2 ${
            imageError ? "border-destructive" : "border-border"
          }`}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
            <img src={preview} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">+ Foto</span>
          )}
        </label>
        <input
          id={id("image")}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-invalid={imageError}
          onChange={(e) => onImage(e.target.files?.[0] ?? null)}
        />
        {imageError && <p className="text-sm text-destructive">Agrega una foto.</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor={id("title")}>Título</Label>
          <Input id={id("title")} aria-invalid={!!rowErrors?.title} {...register(`artworks.${index}.title`)} />
          <FieldError message={rowErrors?.title?.message} />
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor={id("technique")}>Técnica</Label>
          <Input
            id={id("technique")}
            placeholder="Óleo, acrílico, fotografía…"
            aria-invalid={!!rowErrors?.technique}
            {...register(`artworks.${index}.technique`)}
          />
          <FieldError message={rowErrors?.technique?.message} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={id("width")}>Ancho (cm)</Label>
          <Input id={id("width")} inputMode="decimal" aria-invalid={!!rowErrors?.widthCm} {...register(`artworks.${index}.widthCm`)} />
          <FieldError message={rowErrors?.widthCm?.message} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={id("height")}>Alto (cm)</Label>
          <Input id={id("height")} inputMode="decimal" aria-invalid={!!rowErrors?.heightCm} {...register(`artworks.${index}.heightCm`)} />
          <FieldError message={rowErrors?.heightCm?.message} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={id("rent")}>Renta mensual (MXN)</Label>
          <Input id={id("rent")} inputMode="decimal" aria-invalid={!!rowErrors?.monthlyRent} {...register(`artworks.${index}.monthlyRent`)} />
          <FieldError message={rowErrors?.monthlyRent?.message} />
        </div>
        {onRemove && (
          <div className="flex items-end justify-end">
            <Button type="button" variant="ghost" onClick={onRemove}>
              Quitar
            </Button>
          </div>
        )}
      </div>
    </fieldset>
  )
}
