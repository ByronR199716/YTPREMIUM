import { useEffect } from 'react'
import { AppState } from 'react-native'
import { checkConnection } from '@/lib/offline'

/**
 * YTPremium: revisa la conexión al abrir la app y cada 3 s mientras está en pantalla.
 * Sin internet al abrir, o al volver a la app → "Mis descargas". Cuando vuelve → aviso y se recarga la página.
 */
export const OfflineWatcher = () => {
  useEffect(() => {
    checkConnection(true)
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') checkConnection()
    }, 3000)
    let left = false
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') left = true
      if (state !== 'active') return
      checkConnection(left)
      left = false
    })
    return () => {
      clearInterval(timer)
      sub.remove()
    }
  }, [])
  return null
}
