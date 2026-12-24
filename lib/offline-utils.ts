// YTPremium: "Mis descargas". Funciones puras (se prueban en offline-utils.test.ts).

export interface OfflineVideo {
  /** content:// del archivo en la carpeta Descargas; también sirve de id. */
  id: string
  url: string
  videoId: string
  title: string
  channel: string
  /** file:// de la miniatura guardada en el teléfono, o vacío. */
  thumbnail: string
  durationMs: number
  size: number
  mime: string
  kind: 'video' | 'audio'
  addedAt: number
  /** El archivo ya no está en el teléfono (lo borraron desde la galería, por ejemplo). */
  missing?: boolean
}

const AUDIO_EXTENSIONS = new Set(['m4a', 'mp3', 'opus', 'ogg', 'aac', 'wav', 'flac'])

/** "Mi video [137+140].mp4" (nombre que pone yt-dlp) → "Mi video". */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[A-Za-z0-9]{1,5}$/, '')
  const clean = base.replace(/\s*\[[^\]]*\](?:\s*\(\d+\))?\s*$/, '').trim()
  return clean || base.trim() || name
}

export function kindOf(mime: string, name: string, hasVideo?: boolean): 'video' | 'audio' {
  if (hasVideo === true) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/')) return hasVideo === false ? 'audio' : 'video'
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return AUDIO_EXTENSIONS.has(ext) ? 'audio' : 'video'
}

/** El número final de content://media/external/downloads/123 (las dos formas de escribirlo). */
export function mediaKey(uri: string): string {
  const match = uri.match(/(\d+)\/?$/)
  return match ? match[1] : uri
}

export function sameFile(a: string, b: string): boolean {
  return a === b || (a.startsWith('content://') && b.startsWith('content://') && mediaKey(a) === mediaKey(b))
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const total = Math.round(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  const digits = unit >= 3 || value < 10 ? 1 : 0
  return `${value.toFixed(digits).replace('.', ',')} ${units[unit]}`
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']

export function formatAddedAt(ms: number, now = Date.now()): string {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const day = 24 * 3600 * 1000
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  if (ms >= startOfToday.getTime()) return 'Hoy'
  if (ms >= startOfToday.getTime() - day) return 'Ayer'
  const d = new Date(ms)
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${sameYear ? '' : ` ${d.getFullYear()}`}`
}

/** Miniaturas de YouTube a probar, de mejor a peor (sin bandas negras). */
export function thumbnailUrls(videoId: string): string[] {
  if (!videoId) return []
  return [`https://i.ytimg.com/vi/${videoId}/hq720.jpg`, `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`]
}

/** Agrega o reemplaza (mismo archivo) y deja las más recientes primero. */
export function upsertOffline(items: OfflineVideo[], item: OfflineVideo): OfflineVideo[] {
  const rest = items.filter((x) => !sameFile(x.id, item.id))
  return [item, ...rest].sort((a, b) => b.addedAt - a.addedAt)
}

/** Archivos encontrados en Descargas que todavía no están en la lista. */
export function newFromScan<T extends { uri: string }>(items: OfflineVideo[], scanned: T[]): T[] {
  return scanned.filter((s) => !items.some((x) => sameFile(x.id, s.uri)))
}

/**
 * Sin internet: ¿abrir "Mis descargas" sola? Siempre al abrir la app o volver a ella, salvo que
 * haya un video abierto (puede seguir con lo ya cargado). `before` null = la app recién arranca.
 */
export function shouldOpenOnCheck(o: { opening: boolean; before: boolean | null; videoOpen: boolean }): boolean {
  if (o.before === null) return true
  return o.opening && !o.videoOpen
}

/** Errores de carga que significan "sin internet" (texto de Chromium / WebView). */
export function isOfflineError(description?: string): boolean {
  if (!description) return false
  return /INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NETWORK_CHANGED|ADDRESS_UNREACHABLE|CONNECTION_(REFUSED|TIMED_OUT|RESET|CLOSED|FAILED|ABORTED)|TIMED_OUT|PROXY_CONNECTION_FAILED|host lookup|Unable to resolve|net::ERR_FAILED/i.test(
    description,
  )
}
