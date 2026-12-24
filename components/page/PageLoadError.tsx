import { useEffect, useRef } from 'react'
import { Pressable, View } from 'react-native'
import MaterialIcons from '@react-native-vector-icons/material-icons'
import { useValue } from '@legendapp/state/react'
import { t } from 'i18next'
import { NouText } from '../NouText'
import { NouButton } from '../button/NouButton'
import { nIf } from '@/lib/utils'
import { isOfflineError } from '@/lib/offline-utils'
import { autoOpenOnLoadError, offlineSupported } from '@/lib/offline'
import { offline$, offlineUi$ } from '@/states/offline'

/**
 * Covers the stock WebView error page, which offers no way back once a load
 * fails — pull to refresh is off on /watch and /shorts (#339).
 *
 * YTPremium: sin internet, lleva a "Mis descargas".
 */
export const PageLoadError = ({ description, onRetry }: { description?: string; onRetry: () => void }) => {
  const items = useValue(offline$.items)
  const offline = isOfflineError(description)
  const available = offlineSupported ? items.filter((x) => !x.missing).length : 0
  const online = useValue(offlineUi$.online)
  const reconnectCount = useValue(offlineUi$.reconnectCount)
  const firstReconnect = useRef(reconnectCount)

  // Sin internet: en vez de quedarse en el error, abrir "Mis descargas" (una vez por apertura).
  useEffect(() => {
    if (offline || online === false) autoOpenOnLoadError()
  }, [offline, online])

  // Volvió el internet: recargar la página que falló.
  useEffect(() => {
    if (reconnectCount !== firstReconnect.current) onRetry()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reconnectCount])

  return (
    <View className="absolute inset-0 items-center justify-center gap-4 px-8 bg-white dark:bg-zinc-900">
      <View className="h-20 w-20 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800">
        <MaterialIcons name={offline ? 'wifi-off' : 'cloud-off'} size={40} color="#a1a1aa" />
      </View>
      <NouText className="text-xl font-semibold text-center">
        {offline ? t('offline.noConnectionTitle') : t('pageLoadError.title')}
      </NouText>
      <NouText className="text-center text-zinc-600 dark:text-zinc-400">
        {offline && offlineSupported ? t('offline.noConnectionText') : t('pageLoadError.description')}
      </NouText>
      {nIf(
        description && !offline,
        <NouText className="text-center text-xs text-zinc-500 dark:text-zinc-500">{description}</NouText>,
      )}
      {nIf(
        offlineSupported,
        <Pressable
          onPress={() => offlineUi$.open.set(true)}
          className="w-full max-w-[360px] flex-row items-center gap-3 rounded-3xl px-5 py-4 active:opacity-80"
          style={{ backgroundColor: '#ff0033' }}
        >
          <View className="h-11 w-11 items-center justify-center rounded-full bg-white/20">
            <MaterialIcons name="offline-pin" size={26} color="white" />
          </View>
          <View className="flex-1">
            <NouText className="text-base font-bold text-white">{t('offline.openButton')}</NouText>
            <NouText className="text-xs text-white/80">
              {available > 0 ? available === 1 ? t('offline.availableOne') : t('offline.availableMany', { count: available }) : t('offline.noDownloadsYet')}
            </NouText>
          </View>
          <MaterialIcons name="chevron-right" size={26} color="white" />
        </Pressable>,
      )}
      <NouButton variant="outline" onPress={onRetry}>
        {t('buttons.retry')}
      </NouButton>
    </View>
  )
}
