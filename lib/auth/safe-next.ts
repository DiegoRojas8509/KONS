// Where to go after signing in: only internal paths. Anything that could leave the site
// ("//host", "https://host", "/\host", control characters) is dropped.
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/")) return null
  if (value.startsWith("//") || value.includes("\\")) return null
  if (/[\u0000-\u001f]/.test(value)) return null
  return value
}
