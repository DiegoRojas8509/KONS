# Registro de artista "de un jalón" y acceso admin — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un artista se registra con cuenta, perfil, galería y obras en una sola página. Un evaluador entra a la administración en `/admin-kons` con una contraseña ligera.

**Architecture:** Una migración agrega `portfolio_url`, deja que un artista `pending` maneje sus borradores y bloquea aprobar obras de artistas no aprobados. Un server action `registerArtist(FormData)` hace `signUp` y luego, con el cliente admin y solo para el `artist_id` recién creado, inserta galería, obras e imágenes (WebP hecho en el navegador). Si algo falla, borra al usuario (las FK en cascada limpian lo demás). El acceso admin es un server action que compara la contraseña y hace `signInWithPassword` con una cuenta de operador del entorno.

**Tech Stack:** Next.js 16 (App Router, Cache Components), Supabase (Postgres/RLS/Storage/Auth), React Hook Form + Zod 4, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-30-registro-un-jalon-design.md`

## Global Constraints
- No instalar librerías nuevas. No hay framework de pruebas: las pruebas son SQL con roles simulados (MCP supabase `execute_sql` dentro de `begin … rollback`) y e2e con la skill webapp-testing (Playwright en Python, script en el scratchpad).
- Textos de interfaz en español y mínimos (sin copy explicativo). Código y comentarios en inglés.
- Toda mutación por Server Actions; Zod también en el servidor. Nada de `any`. Nunca `select('*')` en lecturas públicas.
- La service role solo en server actions (`lib/supabase/admin.ts`).
- Imágenes WebP, máx. 2000 px, convertidas en el navegador con `toWebp` de `lib/client/upload-artwork-images.ts`.
- Obras en el registro: de 1 a 6, cada una con 1 foto obligatoria, título, técnica, ancho, alto y renta mensual.
- `portfolio_url`: opcional, `^https?://`, largo ≤ 300.
- Variables nuevas (solo servidor): `ADMIN_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_ACCOUNT_PASSWORD`. Se documentan en `.env.example` y en CLAUDE.md §9.
- Commits en español con prefijo de área (`db:`, `artista:`, `operador:`, `sitio:`, `auth:`), en `feature/sprint1`, con push.
- Jira: antes de cada tarea, ticket en "En curso" asignado a Diego; al verificarla, "Listo".

## Review Focus
1. **Correo ya registrado:** `signUp` con un correo existente debe dar "Ese correo ya tiene cuenta" sin crear galería ni obras huérfanas. Prueba en la Tarea 3, e2e paso "correo repetido".
2. **Falla una imagen a medio registro:** si la subida de la obra 3 falla, no queda usuario ni artista. Prueba en la Tarea 3: forzar un archivo con tipo no permitido después de pasar Zod (caso `image/gif` disfrazado) y verificar en SQL que no existe el correo.
3. **Obra de artista pendiente aprobada por accidente:** `review_entity('artwork', …, 'approved')` debe fallar si el artista no está `approved`. Prueba SQL en la Tarea 1.
4. **Artista rechazado edita borradores:** debe seguir bloqueado. Prueba SQL en la Tarea 1.
5. **Contraseña admin vacía o variables sin configurar:** `/admin-kons` responde "Contraseña incorrecta" y nunca inicia sesión si `ADMIN_PASSWORD` no está definida. Prueba en la Tarea 4.

---

### Task 0: Jira
- [ ] Crear bajo la épica de artista/auth (etiqueta `sprint1`, sprint 1, "Story points: N"): **Registro de artista en un solo flujo** (5), **Portafolio del artista** (1), **Acceso admin ligero /admin-kons** (2), **Nav pública con sesión** (1). Anotar las claves para los commits.
- [ ] Verificar con `list_migrations` si `20261021130000_security_hardening.sql` (sin seguimiento en git) ya está aplicada. Si lo está, commitearla tal cual (`db: endurecimiento de seguridad del sprint 1`). Si no, preguntarle a Diego antes de seguir.

### Task 1: Migración — portafolio, artistas pendientes activos y candado de aprobación

**Files:**
- Create: `supabase/migrations/20261130100000_one_step_signup.sql`
- Modify: `lib/supabase/database.types.ts` (regenerado)

**Interfaces:**
- Produces: columna `artists.portfolio_url text null`; `private.current_active_artist_id() returns uuid` (id del artista del llamador si `status in ('pending','approved')`); `review_entity` lanza `errcode '22023'` con el mensaje `artist not approved` al aprobar una obra de un artista no aprobado.

- [ ] **Step 1: Escribir la migración**
  - `add column portfolio_url` con check `portfolio_url is null or (portfolio_url ~ '^https?://' and length(portfolio_url) <= 300)`; `grant update (portfolio_url)` y `grant insert (portfolio_url)` a `authenticated` con el mismo patrón por columna que `instagram`, y `grant select (portfolio_url)` a `anon` y `authenticated`.
  - `create function private.current_active_artist_id()` (security definer, `search_path = ''`, mismos grant/revoke que `current_approved_artist_id`).
  - Recrear (drop + create, mismo nombre) cada política de `galleries`, `artworks`, `artwork_images` y `storage.objects` (bucket `artworks`) que hoy usa `current_approved_artist_id()`, cambiándola por `current_active_artist_id()`. Las de `artworks` parten de la versión de `20261021130000_security_hardening.sql` (con columnas calificadas).
  - `create or replace function public.review_entity`: en la rama `artwork` con `p_decision = 'approved'`, antes del update, si `not exists (select 1 from public.artworks w join public.artists a on a.id = w.artist_id where w.id = p_entity_id and a.status = 'approved')`, entonces `raise exception 'artist not approved' using errcode = '22023'`.
  - En `private.handle_new_user`, leer también `city` de los metadatos (trim, ≤ 80) e insertarla en `artists`.
- [ ] **Step 2: Aplicar** con MCP `apply_migration` (mismo nombre) y regenerar los tipos con `generate_typescript_types` → `lib/supabase/database.types.ts`.
- [ ] **Step 3: Pruebas SQL** (`begin; … rollback;` con `set local role authenticated` y `set local request.jwt.claims` del usuario). Debe pasar lo siguiente:
  - El artista `pending` inserta una galería y una obra `draft`, la pasa a `pending_review` e inserta en `artwork_images` → OK.
  - El artista `rejected` intenta insertar una galería → 0 filas o error RLS.
  - El operador llama `review_entity('artwork', <obra de pendiente>, 'approved')` → error `artist not approved`. Después de aprobar al artista, la misma llamada → OK.
  - `update artists set portfolio_url = 'ftp://x'` → viola el check.
  - `anon` puede leer `portfolio_url` de un artista aprobado.
- [ ] **Step 4: `npm run build`** para confirmar que los tipos nuevos compilan. Commit `db: portafolio, artistas pendientes con borradores y candado de aprobación (SCRUM-xx)` y push.

### Task 2: Portafolio en perfil y vistas

**Files:**
- Modify: `lib/validations/artist.ts`, `components/artist/profile-form.tsx`, `app/artista/perfil/page.tsx`, `lib/actions/artist.ts`, `lib/data/public-artwork.ts`, `app/(public)/catalogo/obra/[id]/page.tsx`, `app/operador/artistas/[id]/page.tsx`

**Interfaces:**
- Produces: `artistProfileSchema` gana `portfolioUrl: string` ("" o URL `https?://`, ≤ 300) y `toArtistProfileRow` devuelve `portfolio_url: string | null`. `PORTFOLIO_PATTERN` se exporta desde `lib/validations/artist.ts`.

- [ ] **Step 1:** Agregar el campo al esquema, al formulario ("Portafolio", placeholder `https://`), al valor por defecto del perfil y al `select` público (`artists(…, instagram, portfolio_url)`). En la obra pública, el enlace "Portafolio" va junto al de Instagram (`target="_blank" rel="noopener noreferrer"`). El operador lo ve como `Field`.
- [ ] **Step 2: Verificar:** `npm run lint && npm run build`. Luego e2e: el artista aprobado guarda `https://ejemplo.com` en el perfil y aparece en la obra pública; `ejemplo` muestra el error del campo.
- [ ] **Step 3:** Commit `artista: portafolio en el perfil (SCRUM-xx)` y push.

### Task 3: Registro en un solo flujo

**Files:**
- Create: `lib/validations/signup.ts`, `lib/actions/register-artist.ts`, `components/auth/signup-form.tsx`, `components/auth/signup-artwork-row.tsx`
- Modify: `app/(auth)/registro/page.tsx`, `components/artist/artist-gate.tsx`, `app/operador/artistas/[id]/page.tsx`, `app/operador/obras/[id]/page.tsx`, `next.config.ts`
- Delete: `components/auth/register-form.tsx`, `signUp` y `registerSchema` en `lib/actions/auth.ts` y `lib/validations/auth.ts` (ya no se usan)

**Interfaces:**
- Consumes: `artistProfileSchema`/`toArtistProfileRow` (Task 2); `galleryFormSchema` existente en `lib/validations/gallery.ts` (usar su nombre real); `parseDecimal`/`parseMoney` y los límites de `artworkSchema`; `toWebp(file)`; `storagePathFor(artistId, artworkId, type)` y `ALLOWED_IMAGE_TYPES`/tamaño máximo de `lib/validations/artwork-images.ts`; `createAdminClient()` de `lib/supabase/admin.ts`.
- Produces:
  - `signupSchema` (Zod) con `{ displayName, fullName, email, password, city, bio, statement, instagram, portfolioUrl, gallery: { title, description }, artworks: SignupArtwork[] (min 1, max 6) }`, donde `SignupArtwork = { title, technique, widthCm, heightCm, monthlyRent }` (strings, igual que en `artworkSchema`). Se exportan `SignupInput` y `MAX_SIGNUP_ARTWORKS = 6`.
  - `registerArtist(formData: FormData): Promise<{ error: string } | { message: string }>`. `formData` lleva `payload` (JSON de `SignupInput`) e `image_0 … image_n` (un `File` WebP por obra, mismo índice). Si hay sesión, hace `redirect("/artista")`.

- [ ] **Step 1: `signupSchema`** reutiliza los campos existentes (pick/extend de los esquemas actuales; nada de duplicar reglas). `fullName` es opcional y, si va vacío, se usa `displayName`.
- [ ] **Step 2: `registerArtist`**, en este orden:
  1. Parsear `payload` con `signupSchema`. Validar que haya exactamente una imagen por obra, tipo `image/webp` y dentro del tamaño máximo existente. Si no, `{ error }`.
  2. `supabase.auth.signUp` (cliente de servidor) con metadatos `full_name`, `display_name`, `city` y `emailRedirectTo` como hoy. Si la respuesta trae `user.identities` vacío o el error indica que ya existe, devolver `{ error: "Ese correo ya tiene cuenta." }`.
  3. Con `createAdminClient()`: leer `artists.id` por `profile_id = user.id`; `update artists` con bio, statement, instagram y portfolio_url (vía `toArtistProfileRow`); `insert galleries` (con el slug que use `createGallery`, reutilizar su helper); `insert artworks` con `status: 'pending_review'`, `gallery_id` y las medidas parseadas (orientation la calcula la BD como hoy); `storage.from('artworks').upload(storagePathFor(...), file, { contentType: 'image/webp' })`; `insert artwork_images` con `position: 0, is_primary: true`.
  4. Si cualquier paso de (3) falla: borrar los objetos de storage subidos y luego `admin.auth.admin.deleteUser(user.id)`. Hay que confirmar en la migración base que `profiles`→`artists`→`galleries`/`artworks`→`artwork_images` borran en cascada; si alguna FK no lo hace, borrar en orden inverso a mano. Devolver `{ error: "No pudimos completar tu registro. Inténtalo de nuevo." }`.
  5. Si `data.session` existe, `redirect("/artista")`. Si no, `{ message: "Revisa tu correo para confirmar tu cuenta." }`.
- [ ] **Step 3: `next.config.ts`**: `experimental: { serverActions: { bodySizeLimit: "15mb" } }` (confirmar la clave en `node_modules/next/dist/docs/`).
- [ ] **Step 4: `SignupForm`** (client): RHF + `zodResolver(signupSchema)` y `useFieldArray` para las obras. Secciones con `SectionHeader` numeradas: `01 Tú`, `02 Sobre ti`, `03 Galería`, `04 Obras`. `SignupArtworkRow` tiene un input de archivo con vista previa, los cinco campos y "Quitar"; "+ Otra obra" se oculta al llegar a 6. Al enviar: `toWebp` a cada foto y luego se arma `FormData` y se llama `registerArtist`. Botón "Enviar a revisión", deshabilitado mientras envía. La foto faltante muestra error en su fila.
- [ ] **Step 5: `ArtistGate`**: `pending` renderiza `children` con una banda superior "Tu cuenta está en revisión" (mono, `paper-2`). `rejected` se queda como está.
- [ ] **Step 6: Operador.** En `artistas/[id]` listar las obras del artista (título, estado, link a `/operador/obras/[id]`), con una consulta en `lib/data/operator.ts`. En `obras/[id]`, si el artista no está `approved`, deshabilitar "Aprobar" con el texto "Primero aprueba al artista".
- [ ] **Step 7: Verificar:** `npm run lint && npm run build`. Luego e2e con webapp-testing contra `npm run dev`:
  - registro completo con 2 obras → llega a `/artista` con la banda; en SQL existen artista `pending`, 1 galería, 2 obras `pending_review` y 2 `artwork_images` primarias;
  - correo repetido → "Ese correo ya tiene cuenta." y en SQL no aparece una galería nueva;
  - obra sin foto → error en la fila y no se envía nada;
  - falla a medio camino (sustituir temporalmente la segunda imagen por un `Blob` con tipo `image/gif` en el FormData) → error y en SQL no existe el correo;
  - el operador ve las 2 obras en el detalle del artista, "Aprobar" deshabilitado en la obra; aprueba al artista y luego la obra.
  - Limpieza: borrar los usuarios de prueba con la API admin (al operador de último).
- [ ] **Step 8:** Commit `auth: registro de artista en un solo flujo (SCRUM-xx)` y push.

### Task 4: Acceso admin `/admin-kons`

**Files:**
- Create: `app/(auth)/admin-kons/page.tsx`, `components/auth/admin-access-form.tsx`, `lib/actions/admin-access.ts`
- Modify: `proxy.ts`, `.env.example`, `.env.local` (pedirle los valores a Diego o generar la cuenta de operador de demo)

**Interfaces:**
- Produces: `enterAdmin(input: { password: string }): Promise<{ error: string }>`, que hace `redirect("/operador")` si la contraseña es correcta.

- [ ] **Step 1: `enterAdmin`**: Zod (`password` 1–72). Si falta alguna variable `ADMIN_*` o la contraseña no coincide (comparar con `timingSafeEqual` sobre buffers de igual largo), devolver `{ error: "Contraseña incorrecta." }`. Si coincide, `signInWithPassword({ email: ADMIN_EMAIL, password: ADMIN_ACCOUNT_PASSWORD })`. Si el perfil no es `operator`, cerrar sesión y devolver el mismo error. Si todo va bien, `redirect("/operador")`.
- [ ] **Step 2: Página:** wordmark, un solo `Input type="password"` y el botón "Entrar". Sin texto explicativo. Ponerle `robots: { index: false }` en la metadata.
- [ ] **Step 3: `proxy.ts`**: agregar `/admin-kons` a `AUTH_PAGES` y al `matcher` (sin sesión → se queda; con sesión → su home).
- [ ] **Step 4: Cuenta de demo:** si no existe, crear el usuario operador con la API admin, promoverlo (`update profiles set role='operator'`) y borrar su fila de `artists` (ver nota de la migración `20261021100000`). Poner las variables en `.env.local` y documentarlas en `.env.example` (valores vacíos) y en CLAUDE.md §9. Recordarle a Diego que las agregue en Vercel.
- [ ] **Step 5: Verificar** con e2e: contraseña vacía → error del campo; incorrecta → "Contraseña incorrecta."; correcta → `/operador` con las tres pestañas. Volver a `/admin-kons` con sesión → redirige a `/operador`. Con `ADMIN_PASSWORD` sin definir (reiniciando dev sin ella) → "Contraseña incorrecta.". `npm run lint && npm run build`.
- [ ] **Step 6:** Commit `operador: acceso admin ligero en /admin-kons (SCRUM-xx)` y push.

### Task 5: Nav pública con sesión y cierre

**Files:**
- Modify: `components/site/site-header.tsx`, `app/(public)/layout.tsx`, `lib/actions/auth.ts`, `CLAUDE.md`
- Create: `components/site/account-nav.tsx`

**Interfaces:**
- Consumes: `homePathForRole(role)` de `lib/auth/roles`; `signOut()`.

- [ ] **Step 1: `AccountNav`** (server component async): lee la sesión y el rol. Sin sesión: "Soy artista" y "Entrar". Con sesión: "Mi panel" (`homePathForRole(role)`) y "Salir" (form con `signOut`). `SiteHeader` lo renderiza dentro de `<Suspense>` con las ligas de visitante como fallback (Cache Components exige Suspense alrededor de `cookies()`).
- [ ] **Step 2:** `signOut` redirige a `/`.
- [ ] **Step 3: Verificar** con e2e: visitante ve "Entrar"; artista con sesión ve "Mi panel" y "Salir"; "Salir" lleva a `/` y vuelve a mostrar "Entrar". El catálogo sigue cargando sin sesión. `npm run lint && npm run build`.
- [ ] **Step 4: CLAUDE.md** como documento vivo: §1/§5 flujo de registro en un paso y artista pendiente con borradores; §4 `portfolio_url`, `current_active_artist_id` y el candado de `review_entity`; §6 `/admin-kons`; §9 variables `ADMIN_*`.
- [ ] **Step 5:** Commit `sitio: entrar y salir en la nav pública; CLAUDE.md al día (SCRUM-xx)` y push. Mover los tickets a "Listo" con un comentario breve.
- [ ] **Step 6:** Ejecutar `sistema:cerrar-feature` sobre el diff de la rama.
