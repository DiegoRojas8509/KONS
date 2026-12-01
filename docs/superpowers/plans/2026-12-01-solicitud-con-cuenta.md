# Solicitar renta con cuenta de cliente — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pedir la renta de una colección exige una cuenta de cliente; el inicio de sesión se reutiliza y el formulario trae nombre y correo de la cuenta.

**Architecture:** El trigger de alta acepta `account_type = 'client'` (rol `client`, sin fila de artista). `request_rental` pierde el permiso de `anon`. La página de colección muestra el formulario solo con sesión; sin sesión muestra Entrar / Crear cuenta con `?next=`. `requestRental` toma nombre y correo del perfil.

**Tech Stack:** Next.js 16 (Cache Components), Supabase, React Hook Form + Zod 4.

**Spec:** `docs/superpowers/specs/2026-12-01-solicitud-con-cuenta-design.md` · Jira SCRUM-44.

## Global Constraints
- Sin librerías nuevas. Pruebas: SQL con roles simulados (`begin … raise exception 'RESULTS…'`, nada se escribe) + e2e Playwright (venv en el scratchpad; servidor `npx next dev -p 3100 -H 127.0.0.1`).
- Las migraciones las aplica Diego en el SQL Editor (el MCP rechaza `drop`/DDL con confirmación): dejar un `.sql` completo en el portapapeles con `begin; … insert into supabase_migrations.schema_migrations …; commit;`.
- Textos en español y mínimos; código y comentarios en inglés. Zod en el servidor. Sin `any`.
- Sin portal, historial ni renovaciones del cliente. Sin columnas nuevas en `rental_requests`. El rol `operator` nunca sale de metadatos del alta.
- `next` solo acepta rutas internas: empieza con `/`, no con `//`, sin `\`.
- Commits en español con prefijo (`db:`, `auth:`, `sitio:`), con push. Co-Authored-By de Claude Sonnet 5.5.

## Review Focus
1. **Open redirect:** `next=//evil.com`, `next=https://evil.com`, `next=/\evil.com` deben caer al home. Prueba unitaria de `safeNextPath` (script) y e2e.
2. **Escalada de rol:** registrarse con `account_type: 'operator'` (u otro valor) debe crear rol `artist` con fila de artista, nunca operador. Prueba SQL.
3. **Saltarse el login llamando a la base:** `anon` ejecutando `request_rental` por RPC debe fallar. Prueba SQL con `set local role anon`.
4. **Correo distinto al de la cuenta:** aunque el cliente manipule el formulario, la solicitud se guarda con el correo y nombre del perfil. Prueba e2e/SQL.
5. **Artista u operador con sesión pidiendo renta:** debe poder (tiene cuenta), con su correo de perfil.

---

### Task 1: Migración de cuentas de cliente

**Files:** Create `supabase/migrations/20261201100000_client_accounts.sql`.

**Interfaces:** Produces rol `client` por alta con metadato `account_type = 'client'`; `request_rental` solo `authenticated`.

- [ ] **Step 1:** `create or replace function private.handle_new_user()` igual a la versión actual de `20261130100000_one_step_signup.sql`, salvo: `v_client boolean := (new.raw_user_meta_data ->> 'account_type') = 'client'`; `profiles` con rol `case when v_client then 'client' else 'artist' end`; `artists` solo se inserta si `not v_client`. Mantener `revoke execute … from public, anon, authenticated`.
- [ ] **Step 2:** `revoke execute on function public.request_rental(uuid, public.rental_plan, public.payment_frequency, date, text, text, text, text, text, text, text, text, boolean) from anon;`
- [ ] **Step 3: Pruebas SQL** (un solo `execute_sql` con `begin; … do $$ raise exception 'RESULTS => …' $$;`): (a) insertar en `auth.users` un usuario con `account_type: 'client'` → perfil `client` y 0 filas en `artists`; (b) con `account_type: 'operator'` → perfil `artist` y 1 fila en `artists`; (c) sin metadato → `artist`; (d) `set local role anon` + `select public.request_rental(...)` → error `42501`; (e) como el cliente del punto (a) (`set local request.jwt.claims`), `request_rental` sobre una colección publicada con fecha futura → devuelve folio. Anotar resultado esperado: 5/5.
- [ ] **Step 4:** Armar el `.sql` combinado, copiarlo con `pbcopy`, pedirle a Diego que lo corra en el SQL Editor, y verificar con una consulta de solo lectura (`schema_migrations` contiene `20261201100000`). Commit `db: cuentas de cliente y request_rental solo con sesión (SCRUM-44)` y push.

### Task 2: Alta de cliente y `?next=`

**Files:** Create `lib/auth/safe-next.ts`, `lib/actions/client-account.ts`, `components/auth/client-signup-form.tsx`, `components/auth/auth-tabs.tsx`, `app/(auth)/crear-cuenta/page.tsx`. Modify también `app/(auth)/registro/page.tsx`. Modify `lib/actions/auth.ts`, `components/auth/login-form.tsx`, `app/(auth)/login/page.tsx` (si hace falta), `lib/validations/auth.ts`, `proxy.ts`, `components/site/account-nav.tsx`.

**Interfaces:**
- Produces: `AuthTabs({ current: "artista" | "cliente", page: "login" | "signup", next?: string })` (dos enlaces de texto mono, el actual subrayado; en `login` apuntan a `/login?como=…&next=…`, en `signup` a `/registro` y `/crear-cuenta` conservando `next`); `safeNextPath(value: string | null | undefined): string | null` (devuelve la ruta si es interna válida, si no `null`); `clientSignupSchema` (`fullName` 2–80, `email` con `emailSchema`, `password` 8–72); `signUpClient(input: ClientSignupInput & { next?: string }): Promise<{ error: string } | { message: string }>` (redirige a `next` o `/` si hay sesión); `signIn(input: LoginInput, next?: string)` redirige a `safeNextPath(next) ?? homePathForRole(role)`.

- [ ] **Step 1: Prueba de `safeNextPath`** en un script temporal del scratchpad (node con `--experimental-strip-types` o tsx vía `npx tsc` + node): `"/catalogo/x" → "/catalogo/x"`, `"//evil.com" → null`, `"https://evil.com" → null`, `"/\\evil.com" → null`, `"" → null`, `null → null`. Verlo fallar sin la función, luego pasar.
- [ ] **Step 2:** Implementar `safeNextPath`. `signIn` y `signUpClient` lo usan. `signUpClient`: Zod en el servidor, `auth.signUp` con `data: { full_name, account_type: "client" }` y `emailRedirectTo` como `registerArtist`; si el correo ya existe, `"Ese correo ya tiene cuenta."`; sin sesión, `{ message: "Revisa tu correo para confirmar tu cuenta." }`.
- [ ] **Step 3:** `LoginForm` lee `next` y `como` con `useSearchParams` y pasa `next` a `signIn`; `AuthTabs` arriba de las tres pantallas (`/login`, `/registro`, `/crear-cuenta`); el enlace inferior "Crear cuenta" de `/login` apunta a `/registro` si `como=artista` y a `/crear-cuenta?next=…` si `como=cliente` (reemplaza el texto actual "¿Eres artista…?"); `como` por defecto: `cliente` si hay `next`, si no `artista`. `/crear-cuenta` (página + `ClientSignupForm` con `Field` de `components/auth/form-field.tsx`, dentro de `<Suspense>` por `useSearchParams`) con un enlace "Ya tengo cuenta" a `/login?next=…`.
- [ ] **Step 4:** `proxy.ts`: agregar `/crear-cuenta` a `AUTH_PAGES` y al `matcher`. `AccountNav`: si el rol es `client`, mostrar solo "Salir".
- [ ] **Step 5: Verificar** `npx tsc --noEmit`, `npm run lint`; e2e: el selector cambia entre Artista y Quiero rentar en las tres pantallas y conserva `next`; crear cuenta de cliente con `next=/catalogo/<slug>` aterriza ahí con sesión; `login?next=//evil.com` tras entrar cae en `/`; en SQL el perfil es `client` y no existe fila de artista. Commit `auth: cuenta de cliente y regreso con ?next= (SCRUM-44)` y push.

### Task 3: Solicitud con sesión en la colección

**Files:** Create `components/catalog/rental-section.tsx`. Modify `app/(public)/catalogo/[slug]/page.tsx`, `components/catalog/rental-request-form.tsx`, `lib/actions/rental-public.ts`, `lib/validations/rental.ts`.

**Interfaces:**
- Consumes: `safeNextPath` no hace falta; `createClient` del servidor.
- Produces: `RentalSection({ collectionId, monthlyPrice, slug })` (server component async, se renderiza dentro de `<Suspense>`): sin usuario → bloque "Entra para solicitar" con enlaces `Entrar` (`/login?next=/catalogo/<slug>`) y `Crear cuenta` (`/crear-cuenta?next=/catalogo/<slug>`); con usuario → `RentalRequestForm` con `account: { name: string; email: string }`. `rentalRequestSchema` pierde `clientName` y `email`.

- [ ] **Step 1:** En `lib/validations/rental.ts` quitar `clientName` y `email` del esquema (la identidad viene de la cuenta). En `requestRental`: `supabase.auth.getUser()`; sin usuario → `{ error: "Entra para solicitar." }`; leer `profiles.full_name` y `email` (fallback del nombre: parte local del correo); pasarlos como `p_client_name` y `p_email`. El honeypot y los códigos de error se quedan.
- [ ] **Step 2:** `RentalRequestForm`: prop `account`; mostrar arriba una línea `Nombre · correo` de solo lectura; quitar los campos Nombre y Correo; agrupar empresa, teléfono, tipo de espacio, ciudad y mensaje en un `<details>` con `<summary>Más datos (opcional)</summary>`; el aviso de "Solicitud recibida" usa `account.email`.
- [ ] **Step 3:** `RentalSection` según Interfaces; en la página reemplazar `<RentalRequestForm … />` por `<Suspense fallback={…}><RentalSection … /></Suspense>`. Estilo del bloque sin sesión: borde `border-ink`, etiqueta mono `Entra para solicitar` y los dos enlaces como botones (`Button` outline/default).
- [ ] **Step 4: Verificar** `tsc`, `lint`, `build` (si Next pide reintentar por el aviso de seguridad, reintentar). E2E: visitante ve calendario y obras pero no el formulario, con los dos enlaces y `next` correcto; tras entrar vuelve a la colección y ve el formulario con su nombre y correo; enviar una solicitud devuelve folio y en SQL la fila lleva `email` del perfil aunque se altere el DOM para mandar otro; artista/operador con sesión también pueden; honeypot sigue funcionando. Limpiar la solicitud de prueba y los usuarios de prueba (operador de último, ver CLAUDE.md). Commit `sitio: solicitud de renta con cuenta y formulario corto (SCRUM-44)` y push.

### Task 4: Documentación y cierre
- [ ] **CLAUDE.md** (documento vivo): §1 contratación ("Sin cuenta de cliente" → cuenta mínima solo para solicitar), §2 "No se construye" (el portal sigue fuera; la cuenta mínima entra), §5 colección y registro, §6 estructura (`/crear-cuenta`).
- [ ] Jira: SCRUM-44 → Finalizado (transición id 41) con comentario breve.
- [ ] `sistema:cerrar-feature` sobre el rango del cambio; aplicar correcciones claras; commit y push.
