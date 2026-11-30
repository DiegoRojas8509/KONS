# Registro de artista "de un jalón" y acceso admin ligero

Fecha: 2026-11-30 · Origen: retroalimentación del Sprint 1 ("son muchos formularios, está muy pesado").

## Intención
Reducir la fricción para que un artista entre a KONS y hacer la demo más fácil de recorrer:
- El sitio se siente público: cualquiera navega inicio y catálogo, y la nav muestra entrar/salir.
- El artista se registra en **un solo flujo**: cuenta, perfil, galería y obras con fotos.
- El evaluador entra a la administración con solo una contraseña ligera.
- El artista se da crédito con Instagram, bio y portafolio.

## Metas
1. `/registro` es una sola página con cuatro secciones: Tú, Sobre ti, Galería y Obras.
2. Al enviar se crea todo de una vez: artista `pending`, galería y obras en `pending_review` con imágenes.
3. Con sesión, el artista **pendiente** ya entra a su panel. Ahí ve lo que mandó y su estado y puede agregar o editar borradores.
4. La nav pública muestra "Entrar · Soy artista" sin sesión y "Mi panel · Salir" con sesión.
5. `/admin-kons` tiene un solo campo de contraseña y lleva a la bandeja del operador.
6. Hay un campo nuevo `artists.portfolio_url`, que se edita en el registro y en el perfil y se muestra en público junto al Instagram.

## No-metas
- Nada de la sección 2 "No se construye todavía" (pagos, portal del cliente, etc.).
- Ningún subdominio real: es una ruta.
- No cambia el flujo de colecciones ni de rentas.

## Anti-metas (sería fracaso aunque funcione)
- Que algo del artista se vea en el catálogo sin aprobación del operador. Sigue siendo una plataforma curada.
- Que `/admin-kons` deje ver datos de clientes sin contraseña.
- Que el registro se vuelva un formulario larguísimo con campos que hoy son opcionales. La ficha mínima se queda mínima.

## Enfoques considerados
1. **Todo junto a revisión (elegido).** Un solo flujo crea artista, galería y obras como pendientes, y el operador revisa todo en la bandeja. Pide relajar las reglas para que un artista pendiente maneje sus borradores.
2. **Primero la cuenta, luego un solo formulario.** El registro queda igual y, al aprobar, perfil, galería y obras se llenan en una pantalla. Cambia menos la base, pero el artista sigue esperando antes de subir nada. Descartado porque no quita la espera, que es la fricción principal.

Admin: se eligió una **ruta con contraseña ligera** que inicia sesión con una cuenta de operador fija. Se descartó "sin contraseña" porque la bandeja de rentas tiene datos personales de clientes, y el subdominio porque requiere configurar el dominio sin ganar nada para la demo.

## Diseño

### Registro (`/registro`)
Una sola página de formulario (React Hook Form + Zod) con secciones numeradas al estilo editorial:
- **01 Tú:** nombre artístico, nombre completo (opcional, si va vacío se usa el artístico), correo, contraseña, ciudad.
- **02 Sobre ti:** bio, statement, Instagram (`@usuario`, mismo formato que hoy) y portafolio (URL `https://`, opcional).
- **03 Galería:** título (obligatorio) y descripción.
- **04 Obras:** de 1 a 6 obras. Cada una lleva 1 foto obligatoria, título, técnica, ancho, alto y renta mensual. Año, profundidad, paleta y espacios quedan para editarse después en el panel. "+ Otra obra" agrega una fila.

Las fotos se redimensionan y convierten a WebP en el navegador antes de enviar, reutilizando la lógica de `components/artist/artwork-images.tsx`.

**Server action `registerArtist(formData)`:**
1. Valida todo con Zod en el servidor y reutiliza los esquemas de artista, galería y obra.
2. Crea el usuario con `supabase.auth.signUp`. El trigger existente crea `profiles` (rol `artist`) y `artists` (`pending`).
3. Con el cliente admin, y **solo para el `artist_id` recién creado**, actualiza el perfil (bio, statement, ciudad, instagram, portafolio), inserta la galería, inserta las obras en `pending_review` con `gallery_id` y sube cada imagen a `artworks/<artist_id>/...` con su fila en `artwork_images` (`is_primary = true`). Así funciona aunque la confirmación por correo esté activa y no haya sesión todavía.
4. Si falla algo después del alta, borra lo creado (usuario incluido, con la API admin) y devuelve un error corto. El registro no queda a medias.
5. Con sesión, redirige a `/artista`. Sin sesión, muestra "Revisa tu correo para confirmar".

`next.config.ts` sube `experimental.serverActions.bodySizeLimit` a ~15 MB: 6 fotos WebP de 2000 px caben de sobra.

### Base de datos (migración nueva)
- `alter table artists add column portfolio_url text` con un check de URL `https?://` y largo ≤ 300. También va el grant de columna para que el artista la actualice y el `select` para `anon` (es un campo público).
- Las políticas de `galleries`, `artworks`, `artwork_images` y storage cambian `current_approved_artist_id()` por una función nueva `private.current_active_artist_id()`, que acepta artistas con estado `pending` o `approved` (no `rejected`).
- `review_entity`: no deja **aprobar** una obra si su artista no está `approved` (error claro). Así nada se cuela al catálogo.
- `database.types.ts` se regenera.

### Panel del artista
- `ArtistGate` deja pasar a artistas `pending`, con una banda arriba: "Tu cuenta está en revisión". Para `rejected` se queda la pantalla actual con el motivo.
- Perfil: se agrega el campo portafolio.

### Operador
- En la bandeja, el detalle del artista lista las obras que mandó con link a cada una, para revisarlas en una sola pasada.
- En el detalle de una obra, el botón "Aprobar" se deshabilita con el texto "Primero aprueba al artista" si el artista sigue pendiente.

### Acceso admin (`/admin-kons`)
- Página pública con un solo campo de contraseña.
- El server action compara contra `ADMIN_PASSWORD` (variable de entorno, solo servidor; para la demo, algo ligero tipo `kons2026`). Si coincide, hace `signInWithPassword` con `ADMIN_EMAIL` y `ADMIN_ACCOUNT_PASSWORD` (cuenta de operador real, también en el entorno) y redirige a `/operador`.
- Un intento equivocado responde "Contraseña incorrecta". La seguridad de la base no cambia: se entra como un operador normal.
- `proxy.ts` agrega `/admin-kons` al matcher: con sesión de operador redirige a `/operador`.

### Nav pública y público
- `app/(public)/layout.tsx` lee la sesión. Sin sesión muestra "Entrar · Soy artista". Con sesión muestra "Mi panel" (según el rol) y "Salir".
- `signOut` redirige a `/` en vez de `/login`.
- Donde ya se muestra el Instagram del artista, se agrega el portafolio. No se agrega texto explicativo.

### Jira
Antes de programar se crean tickets bajo la épica de artista/auth con etiqueta `sprint1`: registro de un jalón, portafolio, acceso admin ligero y nav pública con sesión.

## Queda a criterio de quien implemente
- Cómo se ve el formulario dentro del estilo editorial (tokens, tipografía y `SectionHeader` existentes).
- El máximo de 6 obras y de 15 MB se puede ajustar si la práctica lo pide.
- Cómo se hace el borrado de compensación (paso 4).
