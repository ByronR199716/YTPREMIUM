import { isPageTheme, prefWithTheme, readPref, type PageTheme } from '../lib/page-theme'
import { isYTMusic, whenRootReady } from './utils'

/*
 * YTPremium: YouTube con el mismo tema que la app (ajuste "Tema").
 *
 * Corre antes que los scripts de YouTube. Si la preferencia guardada no es la de la app (primera
 * apertura, o la cambiaron en el menú de YouTube), se corrige y la página se vuelve a cargar.
 * YouTube Music no tiene tema claro, así que ahí no se hace nada.
 */
const RELOADS = 'nou:theme-reloads'
const MAX_RELOADS = 2
const STYLE_ID = 'ytpremium-color-scheme'

let current: PageTheme | null = null
let pending: ReturnType<typeof setInterval> | undefined

function savePref(theme: PageTheme): 'same' | 'saved' | 'failed' {
  const before = readPref(document.cookie)
  const next = prefWithTheme(before, theme)
  if (next === before) return 'same'
  document.cookie = `PREF=${next};domain=.youtube.com;path=/;max-age=63072000;secure`
  return readPref(document.cookie) === next ? 'saved' : 'failed'
}

// El texto de los campos sin color propio (el buscador) sale de color-scheme: sin esto, página
// clara con navegador oscuro escribe blanco sobre blanco.
function applyColorScheme(theme: PageTheme) {
  whenRootReady(() => {
    let style = document.getElementById(STYLE_ID)
    if (!style) {
      style = document.createElement('style')
      style.id = STYLE_ID
      ;(document.head || document.documentElement).appendChild(style)
    }
    style.textContent = `:root { color-scheme: ${theme} !important; }`
  })
}

// "Tema del dispositivo" en la página es el tema de la app, no el del teléfono.
function followAppScheme() {
  const original = window.matchMedia?.bind(window)
  if (!original) return
  window.matchMedia = (query: string) => {
    const match = /^\s*\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)\s*$/i.exec(String(query))
    if (!match || !current) return original(query)
    return original(match[1].toLowerCase() === current ? 'all' : 'not all')
  }
}

/** Un video con sonido, o abierto en su página, no se corta para cambiar de color. */
function isBusy() {
  if (/^\/(watch|shorts|live)\b/.test(location.pathname)) return true
  return [...document.querySelectorAll('video')].some((video) => !video.paused && !video.muted && !video.ended)
}

function reloadWhenFree() {
  clearInterval(pending)
  const attempt = () => {
    if (isBusy()) return false
    clearInterval(pending)
    location.reload()
    return true
  }
  if (!attempt()) pending = setInterval(attempt, 1000)
}

function changeTheme(theme: PageTheme) {
  if (theme === current) return
  current = theme
  savePref(theme)
  applyColorScheme(theme)
  reloadWhenFree()
}

export function installPageTheme() {
  if (isYTMusic) return
  const theme = (window.NouTubeInitialSettings as any)?.pageTheme
  // Sin tema: PC y iPhone, que no usan esto.
  if (!isPageTheme(theme)) return
  current = theme
  followAppScheme()
  applyColorScheme(theme)
  window.addEventListener('noutube:settings', (e) => {
    const next = (e as CustomEvent).detail?.pageTheme
    if (isPageTheme(next)) changeTheme(next)
  })

  try {
    if (savePref(theme) !== 'saved') {
      sessionStorage.removeItem(RELOADS)
      return
    }
    // Tope, por si YouTube deshiciera la preferencia en cada carga.
    const count = Number(sessionStorage.getItem(RELOADS)) || 0
    if (count >= MAX_RELOADS) return
    sessionStorage.setItem(RELOADS, String(count + 1))
    location.reload()
  } catch (e) {
    console.error('installPageTheme', e)
  }
}
