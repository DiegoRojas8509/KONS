import { z } from "zod"

export const emailSchema = z.string().trim().toLowerCase().email("Escribe un correo válido.").max(254)

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Escribe tu contraseña.").max(72),
})

export type LoginInput = z.infer<typeof loginSchema>
