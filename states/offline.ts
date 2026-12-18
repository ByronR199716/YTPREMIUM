import { observable } from '@legendapp/state'
import { syncObservable } from '@legendapp/state/sync'
import { ObservablePersistMMKV } from '@legendapp/state/persist-plugins/mmkv'
import { isAndroid } from '@/lib/utils'
import type { OfflineVideo } from '@/lib/offline-utils'

// YTPremium: lista de "Mis descargas". Se guarda en el teléfono para mostrarla sin internet.
interface Store {
  items: OfflineVideo[]
}

export const offline$ = observable<Store>({ items: [] })

// Estado de la pantalla (no se guarda).
export const offlineUi$ = observable({ open: false, scanning: false })

if (isAndroid) {
  syncObservable(offline$, {
    persist: {
      name: 'offline',
      plugin: ObservablePersistMMKV,
    },
  })
}
