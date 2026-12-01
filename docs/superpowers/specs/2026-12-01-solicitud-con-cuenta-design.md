# Solicitar renta con cuenta de cliente

Fecha: 2026-12-01 · Origen: retroalimentación ("que para solicitar tengas que tener cuenta y que sea fácil rellenar los datos").

## Intención
Que pedir la renta de una colección exija una cuenta, reutilizando el inicio de sesión existente para traer los datos del cliente, y que el formulario sea corto. El catálogo sigue siendo público.

## Metas
1. `/crear-cuenta`: nombre, correo y contraseña. Crea un usuario con rol `client` y **sin** fila en `artists`.
2. `/login` acepta `?next=<ruta interna>` y regresa ahí tras entrar. Solo rutas internas (empiezan con `/`, no con `//`).
3. `/catalogo/[slug]`: sin sesión se ve el calendario y las obras, y el formulario se reemplaza por "Entra para solicitar" con Entrar y Crear cuenta (ambos con `next` a esa colección). Con sesión, el formulario pide plan, pago, fecha y aceptar términos; nombre y correo vienen de la cuenta; empresa, teléfono, tipo de espacio, ciudad y mensaje van en un bloque plegable "Más datos (opcional)".
4. `request_rental` solo la ejecutan usuarios con sesión.
5. Un cliente con sesión ve solo "Salir" en la nav (no tiene panel).
6. **Entrar y crear cuenta se separan en dos caminos** (Diego, 2026-12-01): **Artista** y **Quiero rentar**. Las tres pantallas de acceso (`/login`, `/registro` para artistas, `/crear-cuenta` para quien renta) llevan arriba el mismo selector de dos opciones. En `/login` la opción elegida (`?como=artista|cliente`, por defecto `cliente` si viene un `next`, si no `artista`) cambia el título y a dónde apunta "Crear cuenta" (`/registro` o `/crear-cuenta`). `/registro` y `/crear-cuenta` se enlazan entre sí y a su `/login`. La sesión es la misma para ambos: tras entrar se va a `next` o al inicio del rol; no se bloquea entrar por la pestaña "equivocada".

## No-metas / anti-metas
- Nada de portal del cliente, historial ni renovaciones (Sprint 2+). La cuenta existe solo para solicitar.
- No se agregan columnas a `rental_requests`.
- Nadie puede volverse `operator` desde el alta.
- El catálogo no pide sesión para verse.

## Enfoques considerados
1. **Login mínimo de cliente (elegido):** cuenta rápida más datos precargados.
2. Sin cuenta, formulario corto: descartado porque Diego pidió cuenta obligatoria.
Para el alta de cliente se amplía el trigger existente (`private.handle_new_user`) con un metadato `account_type = 'client'`, en lugar de cambiar el rol después desde el servidor: es atómico y no deja un artista pendiente huérfano.

## Diseño
- **Migración** `20261201100000_client_accounts.sql`:
  - `handle_new_user`: si `raw_user_meta_data->>'account_type' = 'client'`, inserta `profiles` con rol `client` y no inserta `artists`; en cualquier otro caso se comporta como hoy (rol `artist`). El rol nunca sale del metadato.
  - `revoke execute on function public.request_rental(...) from anon`; se mantiene para `authenticated`.
- **`signUpClient`** (server action, `lib/actions/client-account.ts`): Zod en el servidor, `auth.signUp` con `account_type: 'client'`, sesión inmediata o aviso de confirmación; redirige a `next` si es válido.
- **`signIn`** acepta `next` (validado con un helper `safeNextPath`), por defecto el home del rol.
- **`requestRental`** exige sesión; usa `full_name` y `email` del perfil, ignora lo que el formulario mande para esos dos campos.
- **UI:** `RentalRequestForm` recibe `account: { name, email } | null`.
- **CLAUDE.md:** el alcance indica que la cuenta de cliente mínima (solo para solicitar) ya se construye; el portal sigue fuera.

## Queda a criterio de quien implemente
- Estilo del bloque "Entra para solicitar" dentro del layout editorial existente.
- Textos exactos de error, siempre mínimos.
