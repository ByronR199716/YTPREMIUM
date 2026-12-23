// YTPremium: el tema de YouTube sigue al de la app. YouTube lo guarda en la cookie PREF, campo f6
// (número hexadecimal de banderas). Sin ninguna de las dos banderas usa "tema del dispositivo",
// que es prefers-color-scheme (ver content/page-theme.ts).
export type PageTheme = 'dark' | 'light'

const DARK = 0x400
// La otra elección a mano del menú de Apariencia; con ella puesta no se sigue al dispositivo.
const MANUAL = 0x80000

export const isPageTheme = (value: unknown): value is PageTheme => value === 'dark' || value === 'light'

/** PREF con el tema pedido. Conserva todo lo demás (idioma, reproducción automática…). */
export function prefWithTheme(pref: string, theme: PageTheme): string {
  const parts = pref.split('&').filter(Boolean)
  const index = parts.findIndex((part) => part.startsWith('f6='))
  const raw = index >= 0 ? parts[index].slice(3) : ''
  const flags = /^[0-9a-f]{1,8}$/i.test(raw) ? parseInt(raw, 16) : 0
  const base = (flags & ~(DARK | MANUAL)) >>> 0
  const next = theme === 'dark' ? (base | DARK) >>> 0 : base
  if (next === flags && (index >= 0 || next === 0)) return pref
  if (index >= 0) parts.splice(index, 1)
  if (next) parts.splice(index >= 0 ? index : parts.length, 0, `f6=${next.toString(16)}`)
  return parts.join('&')
}

export function readPref(cookie: string): string {
  const found = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('PREF='))
  return found ? found.slice(5) : ''
}
