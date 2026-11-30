import { z } from "zod"

import { artistProfileSchema } from "@/lib/validations/artist"
import { artworkSchema } from "@/lib/validations/artwork"
import { gallerySchema } from "@/lib/validations/gallery"

export const MAX_SIGNUP_ARTWORKS = 6
// All photos travel in one request (next.config bodySizeLimit 4.5mb); keep room for the form data.
export const MAX_SIGNUP_UPLOAD_BYTES = 4 * 1024 * 1024

// Minimal artwork sheet for signup; the rest (year, depth, palette, spaces) is edited later in the panel.
export const signupArtworkSchema = artworkSchema.pick({
  title: true,
  technique: true,
  widthCm: true,
  heightCm: true,
  monthlyRent: true,
})

export const signupSchema = artistProfileSchema.extend({
  // Optional: defaults to the display name when left empty.
  fullName: z.string().trim().max(80, "Máximo 80 caracteres."),
  email: z.string().trim().toLowerCase().email("Escribe un correo válido.").max(254),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(72, "La contraseña es demasiado larga."),
  gallery: gallerySchema,
  artworks: z
    .array(signupArtworkSchema)
    .min(1, "Agrega al menos una obra.")
    .max(MAX_SIGNUP_ARTWORKS, `Máximo ${MAX_SIGNUP_ARTWORKS} obras.`),
})

export type SignupArtwork = z.infer<typeof signupArtworkSchema>
export type SignupInput = z.infer<typeof signupSchema>

export const EMPTY_SIGNUP_ARTWORK: SignupArtwork = { title: "", technique: "", widthCm: "", heightCm: "", monthlyRent: "" }
