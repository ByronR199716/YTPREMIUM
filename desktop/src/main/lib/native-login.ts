import { app, session } from 'electron'
import { spawn, type ChildProcess } from 'child_process'
import { existsSync, mkdtempSync, rmSync } from 'fs'
import { join } from 'path'
import { isGoogleDomain, parseHelperOutput, toElectronCookie, type HelperResult } from './login-cookies'
import { getProxyUrl } from './proxy'

// Inicio de sesión de Google en una ventanita aparte con el WebView2 de Windows
// (desktop/login-helper). La app solo recibe las cookies al terminar.

let child: ChildProcess | null = null
let discard = false

function helperPath() {
  const base = app.isPackaged ? join(process.resourcesPath, 'login-helper') : join(app.getAppPath(), 'login-helper/bin')
  return join(base, 'YTPremiumLogin.exe')
}

export function nativeLoginAvailable() {
  return process.platform === 'win32' && existsSync(helperPath())
}

export function nativeLoginOpen() {
  return child !== null
}

export function cancelNativeLogin() {
  if (!child) return
  discard = true
  child.kill()
}

function runHelper(url: string, profile: string) {
  return new Promise<HelperResult>((resolve) => {
    const proxy = getProxyUrl()
    const proc = spawn(helperPath(), proxy ? [profile, url, proxy] : [profile, url], {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    child = proc
    let output = ''
    proc.stdout!.setEncoding('utf8')
    proc.stdout!.on('data', (chunk) => (output += chunk))
    proc.on('error', (e) => resolve({ status: 'error', message: e.message }))
    proc.on('close', () => resolve(parseHelperOutput(output)))
  })
}

async function importCookies(result: Extract<HelperResult, { status: 'ok' }>) {
  const jar = session.fromPartition('persist:webview').cookies
  // Fuera las cookies anónimas anteriores, para que no se mezclen con la cuenta.
  for (const old of await jar.get({})) {
    if (!isGoogleDomain(old.domain)) continue
    const url = `https://${(old.domain || '').replace(/^\./, '')}${old.path || '/'}`
    await jar.remove(url, old.name).catch(() => {})
  }
  let failed = 0
  for (const cookie of result.cookies) {
    if (!isGoogleDomain(cookie.domain)) continue
    await jar.set(toElectronCookie(cookie)).catch(() => failed++)
  }
  await jar.flushStore()
  if (failed) console.warn(`Sign-in: ${failed} cookie(s) rejected`)
  const signedIn = await jar.get({ url: 'https://www.youtube.com/', name: 'SAPISID' })
  if (!signedIn.length) throw new Error('la sesión no quedó guardada')
}

/** 'fallback': la ventanita no funcionó y hay que usar la anterior. */
export async function openNativeLogin(url: string): Promise<'signed-in' | 'cancelled' | 'fallback'> {
  discard = false
  let profile = ''
  try {
    // Perfil nuevo cada vez: para Google siempre es un primer inicio de sesión.
    profile = mkdtempSync(join(app.getPath('temp'), 'YTPremium-login-'))
    const result = await runHelper(url, profile)
    if (discard || result.status === 'cancelled') return 'cancelled'
    if (result.status === 'error') {
      console.error('Sign-in helper failed:', result.message)
      return 'fallback'
    }
    await importCookies(result)
    return 'signed-in'
  } catch (e) {
    console.error('Sign-in helper failed:', e)
    return 'fallback'
  } finally {
    child = null
    // WebView2 tarda un momento en soltar sus archivos.
    if (profile) removeLater(profile)
  }
}

function removeLater(dir: string, tries = 10) {
  setTimeout(() => {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      if (tries > 1) removeLater(dir, tries - 1)
    }
  }, 1000)
}
