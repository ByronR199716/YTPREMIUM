// Convierte las cookies de la ventanita WebView2 (login-helper) al formato de
// Electron. Sin dependencias de Electron para poder probarlo con `bun test`.

export interface HelperCookie {
  name: string
  value: string
  domain: string
  path: string
  secure: boolean
  httpOnly: boolean
  sameSite: string
  /** Segundos desde 1970; ausente en las cookies de sesión. */
  expires?: number
}

export type HelperResult =
  | { status: 'ok'; cookies: HelperCookie[] }
  | { status: 'cancelled' }
  | { status: 'error'; message: string }

export function isGoogleDomain(domain = '') {
  const host = domain.replace(/^\./, '')
  return (
    ['youtube.com', 'googlevideo.com', 'ytimg.com', 'ggpht.com', 'gstatic.com'].some(
      (d) => host === d || host.endsWith(`.${d}`),
    ) || /(^|\.)google(\.com?)?\.[a-z]+$/.test(host)
  )
}

export function toElectronCookie(cookie: HelperCookie) {
  const host = cookie.domain.replace(/^\./, '')
  const path = cookie.path || '/'
  const sameSite =
    cookie.sameSite === 'Strict'
      ? ('strict' as const)
      : cookie.sameSite === 'Lax'
        ? ('lax' as const)
        : cookie.secure
          ? ('no_restriction' as const)
          : ('unspecified' as const)
  return {
    url: `https://${host}${path}`,
    name: cookie.name,
    value: cookie.value,
    // Sin punto inicial la cookie es solo de ese host (obligatorio para __Host-).
    ...(cookie.domain.startsWith('.') ? { domain: cookie.domain } : {}),
    path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    sameSite,
    ...(cookie.expires ? { expirationDate: cookie.expires } : {}),
  }
}

export function parseHelperOutput(output: string): HelperResult {
  const line = output.trim().split('\n').pop() ?? ''
  try {
    const result = JSON.parse(line)
    if (result?.status === 'cancelled') return result
    if (result?.status === 'ok' && Array.isArray(result.cookies)) return result
    if (result?.status === 'error') return { status: 'error', message: String(result.message) }
  } catch {}
  // Nunca repetir la salida: puede llevar cookies.
  return { status: 'error', message: 'respuesta no válida de la ventanita' }
}
