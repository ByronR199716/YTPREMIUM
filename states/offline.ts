import { observable } from '@legendapp/state'
import { syncObservable } from '@legendapp/state/sync'
import { ObservablePersistMMKV } from '@legendapp/state/persist-plugins/mmkv'
import { isAndroid } from '@/lib/utils'
import type { OfflineVideo } from '@/lib/offline-utils'

// YTPremium: lista de "Mis descargas". Se guarda en el teléfono para mostrarla sin internet.
interface Store {
  items: OfflineVideo[]
  /** Dónde quedó cada video: id → [posición, duración] en segundos ("Continuar viendo"). */
  positions: Record<string, [number, number]>
}

export const offline$ = observable<Store>({ items: [], positions: {} })

// Estado de la pantalla (no se guarda). `playing`: lista y posición del reproductor abierto.
// `online`: null hasta la primera comprobación. `autoOpened`: ya se abrió sola en esta apertura sin
// internet (no volver a abrirla si el cliente la cierra). `reconnected`: volvió el internet.
// `reconnectCount`: sube cada vez que vuelve el internet (para recargar la página que falló).
export const offlineUi$ = observable<{
  open: boolean
  scanning: boolean
  playing: { list: OfflineVideo[]; index: number } | null
  online: boolean | null
  autoOpened: boolean
  reconnected: boolean
  reconnectCount: number
}>({
  open: false,
  scanning: false,
  playing: null,
  online: null,
  autoOpened: false,
  reconnected: false,
  reconnectCount: 0,
})

if (isAndroid) {
  syncObservable(offline$, {
    persist: {
      name: 'offline',
      plugin: ObservablePersistMMKV,
    },
  })
}
