import NouTubeViewModule from '@/modules/nou-tube-view'
import { offline$, offlineUi$ } from '@/states/offline'
import { ui$ } from '@/states/ui'
import { parseVideoId } from './list-formats'
import {
  kindOf,
  mediaKey,
  newFromScan,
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
  offlinePositions?: (typeof NouTubeViewModule)['offlinePositions']
  offlinePlay?: (typeof NouTubeViewModule)['offlinePlay']
}

const native = (isAndroid ? NouTubeViewModule : {}) as OfflineNative

export const offlineSupported = isAndroid && typeof native.offlinePlay === 'function'

const thumbKey = (videoId: string, uri: string) => videoId || `file-${mediaKey(uri)}`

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
  if (gone) offline$.items.set(offline$.items.peek().filter((x) => x.id !== item.id))
  return gone
}

export function offlinePositions(): Record<string, [number, number]> {
  try {
    return native.offlinePositions?.() ?? {}
  } catch {
    return {}
  }
}

/** Abre el reproductor con la lista dada, empezando por `index`. */
export function playOffline(list: OfflineVideo[], index: number) {
  const playable = list.filter((x) => !x.missing)
  const start = Math.max(0, playable.findIndex((x) => x.id === list[index]?.id))
  if (!playable.length || !native.offlinePlay) return
  // Que no suene el video de YouTube al mismo tiempo.
  try {
    ui$.webview.get()?.executeJavaScript?.('NouTube.pause()')
  } catch {}
  native.offlinePlay(
    JSON.stringify(
      playable.map((x) => ({ uri: x.id, title: x.title, subtitle: x.channel, thumbnail: x.thumbnail })),
    ),
    start,
    'Tu teléfono no puede reproducir este archivo. Prueba descargarlo en otra calidad.',
  )
}
