import { z } from "zod"

export const emailSchema = z.string().trim().toLowerCase().email("Escribe un correo válido.").max(254)

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Escribe tu contraseña.").max(72),
})

export const clientSignupSchema = z.object({
  fullName: z.string().trim().min(2, "Escribe tu nombre.").max(80, "Máximo 80 caracteres."),
  email: emailSchema,
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(72, "La contraseña es demasiado larga."),
})

export type LoginInput = z.infer<typeof loginSchema>
export type ClientSignupInput = z.infer<typeof clientSignupSchema>
