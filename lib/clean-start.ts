import { Platform } from 'react-native'
import { createMMKV } from 'react-native-mmkv'
import NouTubeViewModule from '@/modules/nou-tube-view'

/*
 * YTPremium: arranque limpio, una sola vez, al pasar a la versión nueva (base
 * NouTube 0.7.11, 2026-11-30).
 *
 * La versión nueva se instala encima de la anterior (mismo paquete), y los datos
 * guardados por la anterior pueden chocar con el código nuevo (pantalla negra al
 * actualizar encima con prueba-12). La primera vez que se abre:
 * - se borran los ajustes y las pestañas guardadas (vuelven los valores de fábrica);
 * - se borran los datos del navegador interno: cookies (sesión de Google), almacenamiento y caché;
 * - se borra la yt-dlp actualizada, para que vuelva la que trae la app.
 * Se conservan: el código de acceso (MMKV `ytpremium-access`), los videos
 * descargados, la biblioteca, el historial, la cola y el tema (claro u oscuro) elegido.
 *
 * Este archivo se importa primero en index.js, antes que los ajustes: así la app
 * ya carga los valores de fábrica. La parte del navegador (nativa) la termina
 * AccessGate con finishCleanStart() antes de mostrar YouTube.
 * Para repetir la limpieza en otra versión futura, cambiar MARKER.
 */
const MARKER = 'clean_start_v1'
const RESET_KEYS = ['settings', 'tabs']

let pending = false
let hadOldData = false
let keptTheme: 'dark' | 'light' | null = null

if (Platform.OS === 'android') {
  try {
    const access = createMMKV({ id: 'ytpremium-access' })
    if (!access.getBoolean(MARKER)) {
      // Mismo almacenamiento que usa Legend State (ObservablePersistMMKV).
      const persisted = createMMKV({ id: 'obsPersist' })
      hadOldData = persisted.contains('settings')
      try {
        const theme = JSON.parse(persisted.getString('settings') || '{}')?.theme
        if (theme === 'dark' || theme === 'light') keptTheme = theme
      } catch {}
      for (const key of RESET_KEYS) {
        persisted.remove(key)
        persisted.remove(`${key}__m`)
      }
      pending = true
    }
  } catch (e) {
    console.error('clean start failed', e)
  }
}

/** Whether this launch reset the data a previous version left behind. */
export const cleanStartResetOldData = () => hadOldData

/** El tema que el cliente había elegido antes de la limpieza; se vuelve a poner en app/_layout.tsx. */
export const cleanStartKeptTheme = () => keptTheme

export const isCleanStartPending = () => pending

/** Clears the webview data and the updated yt-dlp, then marks the clean start as done. */
export async function finishCleanStart() {
  if (!pending) return
  try {
    await NouTubeViewModule.clearLegacyData?.()
  } catch (e) {
    console.error('clearLegacyData failed', e)
  }
  try {
    createMMKV({ id: 'ytpremium-access' }).set(MARKER, true)
  } catch {}
  pending = false
}
