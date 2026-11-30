import { z } from "zod"

const email = z.string().trim().toLowerCase().email("Escribe un correo válido.").max(254)

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Escribe tu contraseña.").max(72),
})

export type LoginInput = z.infer<typeof loginSchema>
