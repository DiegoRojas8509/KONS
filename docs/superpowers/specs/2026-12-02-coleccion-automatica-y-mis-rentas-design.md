# Colección automática por artista y "Mis rentas"

Fecha: 2026-12-02 · Origen: pedido de Diego ("en cuanto se acepte la obra que se arme la colección…; y cuando se solicita una renta que salga en tu perfil como rentas en proceso"). Decisiones de Diego: una colección **por artista, automática**; "Mis rentas" **con su estado** (no solo las en proceso).

## Intención
Que el catálogo se llene solo conforme el operador aprueba obras, y que quien renta pueda ver en qué va su solicitud.

## Metas
1. Al aprobar una obra (`review_entity`), si tiene galería, entra sola a la colección abierta de esa galería. Si no existe, se **crea y se publica** con esa obra como portada. La exclusividad (una obra, una colección) se mantiene.
2. `/mis-rentas`: solicitudes de la cuenta, de solo lectura: folio, colección (con enlace si está publicada), fechas, plan y estado (En proceso / Confirmada / Liberada con la nota del operador / Cancelada). Las "en proceso" van primero.
3. Enlace "Mis rentas" en la nav para clientes y en el aviso "Solicitud recibida".

## No-metas
- Sin renovaciones, pagos ni edición de solicitudes: el portal completo sigue en Sprint 2+.
- No se migran obras ya aprobadas: la automatización aplica de aquí en adelante (el operador ya armó a mano las colecciones de demo).
- No se quita la exclusividad ni se agrega una colección "general" única.

## Diseño
- **Migración** `20261202100000_auto_collection_and_my_rentals.sql`:
  - `private.attach_to_artist_collection(p_artwork uuid, p_reviewer uuid)`: busca la colección `kind='artist'` con `source_gallery_id` = la galería de la obra. Si existe y no está `retired`, inserta la obra al final (`on conflict do nothing`); si está `retired`, no hace nada. Si no existe, la crea: título `"<galería> · <artista>"` (80 máx., como la conversión manual), slug único, `reveal='open'`, `status='published'`, `created_by` = el operador que aprueba, precio = renta de la obra redondeada a 50 (mínimo 50), `space_types`/`palette` = hasta 3 de la obra, portada = la obra. Una obra sin galería no se agrega.
  - `review_entity` llama a esa función cuando aprueba una obra (misma transacción que `review_logs`).
  - `public.my_rental_requests()` (security definer, solo `authenticated`): devuelve las solicitudes cuyo correo es el del perfil de quien llama, con título, slug y estado de la colección, ordenadas por fecha. No se abre `rental_requests` a lectura directa.
- **UI:** `app/(public)/mis-rentas/page.tsx` (exige sesión; si no, `/login?como=cliente&next=/mis-rentas`), `AccountNav` agrega "Mis rentas" para clientes, `RentalRequestForm` agrega el enlace en la confirmación. Textos mínimos.
- **CLAUDE.md** y pruebas: SQL con roles simulados (aprobar crea colección y la publica; segunda obra se suma; colección retirada no se reactiva; obra sin galería no entra; un cliente solo ve sus solicitudes) y recorrido en navegador.

## Decisiones mías (revisa)
- "Por artista" = por **galería** del artista, porque la colección enlaza a su galería (`source_gallery_id`); con el registro en un paso cada artista tiene una, así que equivale a una por artista.
- El precio no se recalcula al sumar obras: lo fija la primera y el operador lo ajusta como hoy. Igual `space_types` y `palette`.
- Una colección retirada por el operador no se reactiva sola.
