import NouTubeViewModule from '@/modules/nou-tube-view'
import { offline$, offlineUi$ } from '@/states/offline'
import { ui$ } from '@/states/ui'
import { parseVideoId } from './list-formats'
import {
  kindOf,
  mediaKey,
  newFromScan,
  shouldOpenOnCheck,
  thumbnailUrls,
  titleFromFileName,
  upsertOffline,
  type OfflineVideo,
} from './offline-utils'
import { isAndroid } from './utils'

// YTPremium: "Mis descargas". Une la lista guardada con los archivos de la carpeta Descargas
// (android/.../NouOffline.kt) y abre el reproductor sin internet.

type OfflineNative = {
  offlinePrepare?: (typeof NouTubeViewModule)['offlinePrepare']
  offlineExists?: (typeof NouTubeViewModule)['offlineExists']
  offlineListOwn?: (typeof NouTubeViewModule)['offlineListOwn']
  offlineDelete?: (typeof NouTubeViewModule)['offlineDelete']
  isOnline?: (typeof NouTubeViewModule)['isOnline']
}

const native = (isAndroid ? NouTubeViewModule : {}) as OfflineNative

export const offlineSupported = isAndroid && typeof native.offlineListOwn === 'function'

const hash = (text: string) => {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

const thumbKey = (videoId: string, uri: string) =>
  videoId || (uri.startsWith('content://') ? `file-${mediaKey(uri)}` : `file-${hash(uri)}`)

const withTimeout = <T>(promise: Promise<T>, ms: number, fallback: T) =>
  Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))])

/**
 * Canal del video abierto en la página, si es el mismo que se descarga. Lo lee del reproductor
 * de YouTube; si la página no responde, queda vacío (no impide la descarga).
 */
export async function readChannelFromPage(url: string): Promise<string> {
  const videoId = parseVideoId(url)
  const webview = ui$.webview.get()
  const evaluate = webview?.executeJavaScriptAsync ?? webview?.executeJavaScript
  if (!videoId || typeof evaluate !== 'function') return ''
  try {
    const raw = await withTimeout<unknown>(
      evaluate.call(
        webview,
        `(() => { try { const d = document.querySelector('#movie_player')?.getVideoData?.(); ` +
          `return d && d.video_id === ${JSON.stringify(videoId)} ? String(d.author || '') : ''; } catch (e) { return ''; } })()`,
      ),
      2000,
      '',
    )
    const value = typeof raw === 'string' && raw.startsWith('"') ? JSON.parse(raw) : raw
    return typeof value === 'string' ? value.slice(0, 120) : ''
  } catch {
    return ''
  }
}

async function buildItem(base: {
  uri: string
  url: string
  title: string
  channel: string
  addedAt: number
  size?: number
  mime?: string
  name?: string
}): Promise<OfflineVideo> {
  const videoId = parseVideoId(base.url)
  let info: Awaited<ReturnType<NonNullable<OfflineNative['offlinePrepare']>>> | undefined
  try {
    info = await native.offlinePrepare?.(base.uri, thumbnailUrls(videoId), thumbKey(videoId, base.uri))
  } catch (error) {
    console.error('offlinePrepare failed', error)
  }
  const name = info?.name || base.name || ''
  const mime = info?.mime || base.mime || ''
  return {
    id: base.uri,
    url: base.url,
    videoId,
    title: base.title || titleFromFileName(name) || 'Video',
    channel: base.channel,
    thumbnail: info?.thumbnail || '',
    durationMs: info?.durationMs || 0,
    size: info?.size || base.size || 0,
    mime,
    kind: kindOf(mime, name, info ? info.hasVideo : undefined),
    addedAt: base.addedAt,
  }
}

/** Se llama cuando termina una descarga: la agrega a "Mis descargas". */
export async function recordOfflineDownload(download: {
  url: string
  title: string
  channel?: string
  savedPath: string
}) {
  if (!offlineSupported || !download.savedPath.startsWith('content://')) return
  const item = await buildItem({
    uri: download.savedPath,
    url: download.url,
    title: download.title === download.url ? '' : download.title,
    channel: download.channel || '',
    addedAt: Date.now(),
  })
  offline$.items.set(upsertOffline(offline$.items.peek(), item))
}

let refreshing: Promise<void> | null = null

/**
 * Al abrir "Mis descargas": marca los archivos que ya no están y agrega los que la app descargó
 * antes (también los de versiones que no guardaban la lista).
 */
export function refreshOffline(): Promise<void> {
  if (!offlineSupported) return Promise.resolve()
  if (refreshing) return refreshing
  refreshing = (async () => {
    offlineUi$.scanning.set(true)
    try {
      const items = offline$.items.peek()
      if (items.length) {
        const exists = (await native.offlineExists?.(items.map((x) => x.id))) ?? {}
        offline$.items.set(
          offline$.items.peek().map((x) => (x.id in exists ? { ...x, missing: !exists[x.id] } : x)),
        )
      }
      const scanned = (await native.offlineListOwn?.()) ?? []
      for (const found of newFromScan(offline$.items.peek(), scanned)) {
        const item = await buildItem({
          uri: found.uri,
          url: '',
          title: titleFromFileName(found.name),
          channel: '',
          addedAt: found.addedAt || Date.now(),
          size: found.size,
          mime: found.mime,
          name: found.name,
        })
        offline$.items.set(upsertOffline(offline$.items.peek(), item))
      }
    } catch (error) {
      console.error('refreshOffline failed', error)
    } finally {
      offlineUi$.scanning.set(false)
      refreshing = null
    }
  })()
  return refreshing
}

/** Borra el archivo del teléfono (o, si ya no estaba, solo lo quita de la lista). */
export async function deleteOffline(item: OfflineVideo): Promise<boolean> {
  let gone = true
  if (!item.missing) {
    try {
      gone = (await native.offlineDelete?.(item.id, thumbKey(item.videoId, item.id))) ?? false
    } catch (error) {
      console.error('offlineDelete failed', error)
      gone = false
    }
  }
  if (gone) {
    offline$.items.set(offline$.items.peek().filter((x) => x.id !== item.id))
    offline$.positions[item.id].delete()
  }
  return gone
}

/** Guarda dónde quedó el video (en segundos). Al principio o casi al final, se olvida. */
export function saveOfflinePosition(id: string, position: number, duration: number) {
  if (!id) return
  if (!(duration > 0) || position < 5 || position > duration - 10) offline$.positions[id].delete()
  else offline$.positions[id].set([position, duration])
}

export function offlinePosition(id: string): number {
  return offline$.positions[id].peek()?.[0] ?? 0
}

/** Abre el reproductor (dentro de la app) con la lista dada, empezando por `index`. */
export function playOffline(list: OfflineVideo[], index: number) {
  const playable = list.filter((x) => !x.missing)
  const start = Math.max(0, playable.findIndex((x) => x.id === list[index]?.id))
  if (!playable.length) return
  // Que no suene el video de YouTube al mismo tiempo.
  try {
    ui$.webview.get()?.executeJavaScript?.('NouTube.pause()')
  } catch {}
  offlineUi$.playing.set({ list: playable, index: start })
}

// ---- Sin internet → abrir "Mis descargas" ----

/** true / false según la conexión del teléfono; null si no se puede saber. */
export function isOnlineNow(): boolean | null {
  try {
    return native.isOnline?.() ?? null
  } catch {
    return null
  }
}

/**
 * Abre "Mis descargas" sola, si hay algo para ver. Si el cliente la cierra, no vuelve a abrirse
 * hasta que salga de la app y entre otra vez, o regrese el internet.
 */
export function autoOpenOffline(): boolean {
  if (!offlineSupported || offlineUi$.autoOpened.peek() || offlineUi$.open.peek()) return false
  if (!offline$.items.peek().some((x) => !x.missing)) return false
  offlineUi$.autoOpened.set(true)
  offlineUi$.open.set(true)
  return true
}

/** Falló una página: no tapar el video que sigue en el mini reproductor. */
export function autoOpenOnLoadError() {
  if (ui$.playerUrl.peek() && ui$.playerMode.peek() === 'mini') return
  autoOpenOffline()
}

/** Revisa la conexión. `opening`: la app se acaba de abrir o volvió a la pantalla. */
export function checkConnection(opening = false) {
  const online = isOnlineNow()
  if (online === null) return
  const before = offlineUi$.online.peek()
  offlineUi$.online.set(online)
  if (!online) {
    if (shouldOpenOnCheck({ opening, before, videoOpen: Boolean(ui$.playerUrl.peek()) })) {
      // Si ya está abierta cuenta como abierta: al cerrarla no debe volver sola.
      offlineUi$.autoOpened.set(offlineUi$.open.peek())
      autoOpenOffline()
    }
    return
  }
  if (before === false) {
    offlineUi$.autoOpened.set(false)
    offlineUi$.reconnectCount.set((n) => n + 1)
    if (offlineUi$.open.peek()) offlineUi$.reconnected.set(true)
  }
}
