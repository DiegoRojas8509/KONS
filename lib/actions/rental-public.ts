"use server"

import { getRentalAccount } from "@/lib/data/rental-account"
import { createClient } from "@/lib/supabase/server"
import { TERMS_VERSION } from "@/lib/constants/terms"
import { rentalRequestSchema, type RentalRequestInput } from "@/lib/validations/rental"

// A signed-in account asks to rent a collection (name and e-mail come from the account, never from the form).
// The request holds the dates as "en revisión" until the operator resolves it.
export async function requestRental(input: RentalRequestInput): Promise<{ error: string } | { folio: string }> {
  const parsed = rentalRequestSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." }

  // Honeypot filled: pretend it worked, store nothing.
  if (parsed.data.website) return { folio: "R-00000000" }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: "Entra para solicitar." }
  const account = await getRentalAccount(supabase, user)
  if (!account) return { error: "Tu cuenta no tiene correo. Escríbenos y te ayudamos." }
  const d = parsed.data
  const { data, error } = await supabase.rpc("request_rental", {
    p_collection_id: d.collectionId,
    p_plan: d.plan,
    p_frequency: d.frequency,
    p_start: d.startDate,
    // The DB takes name and e-mail from the signed-in profile and ignores these two; they only keep the signature.
    p_client_name: account.name,
    p_email: account.email,
    p_company: d.company || undefined,
    p_phone: d.phone || undefined,
    p_space_type: d.spaceType || undefined,
    p_city: d.city || undefined,
    p_message: d.message || undefined,
    p_terms_version: TERMS_VERSION,
    p_accepted: d.acceptedTerms,
  })

  if (error) {
    switch (error.code) {
      case "23P01":
        return { error: "Esas fechas ya están apartadas. Elige otra fecha de inicio." }
      case "53400":
        return { error: "Ya enviaste varias solicitudes hoy. Escríbenos y te atendemos." }
      case "22008":
        return { error: "La fecha de inicio debe ser de hoy en adelante y dentro de los próximos 18 meses." }
      case "P0002":
        return { error: "Esta colección ya no está disponible." }
      default:
        return { error: "No pudimos enviar la solicitud. Inténtalo de nuevo." }
    }
  }
  return { folio: data }
}
