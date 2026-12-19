import { useEffect, useRef, useState } from 'react'
import { BackHandler, Image, Pressable, ScrollView, View, useWindowDimensions } from 'react-native'
import MaterialIcons from '@react-native-vector-icons/material-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useEventListener } from 'expo'
import { useVideoPlayer, VideoView } from 'expo-video'
import { t } from 'i18next'
import { NouText } from '../NouText'
import { offlineUi$ } from '@/states/offline'
import { offlinePosition, saveOfflinePosition } from '@/lib/offline'
import { formatDuration, type OfflineVideo } from '@/lib/offline-utils'
import { nIf } from '@/lib/utils'

// YTPremium: reproductor de "Mis descargas", dentro de la app (como SpotTube), con el
// reproductor oficial de Expo. Reproduce el archivo guardado en el teléfono, sin internet.

const RED = '#ff0033'

const close = () => offlineUi$.playing.set(null)

/** Un reproductor por archivo: al cambiar de video se crea uno nuevo (más simple y seguro). */
const PlayerBox = ({
  item,
  width,
  onEnded,
}: {
  item: OfflineVideo
  width: number
  onEnded: () => void
}) => {
  const resumeAt = useRef(offlinePosition(item.id))
  const [failed, setFailed] = useState(false)
  const player = useVideoPlayer({ uri: item.id }, (p) => {
    p.timeUpdateEventInterval = 2
    p.staysActiveInBackground = false
    p.play()
  })

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay' && resumeAt.current > 0) {
      try {
        player.currentTime = resumeAt.current
      } catch {}
      resumeAt.current = 0
    }
    if (status === 'error') setFailed(true)
  })

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    try {
      saveOfflinePosition(item.id, currentTime, player.duration)
    } catch {}
  })

  useEventListener(player, 'playToEnd', () => {
    saveOfflinePosition(item.id, 0, 0)
    onEnded()
  })

  const height = Math.round((width * 9) / 16)
  return (
    <View style={{ width, height }} className="bg-black">
      {nIf(
        item.kind === 'audio' && !!item.thumbnail,
        <Image source={{ uri: item.thumbnail }} style={{ position: 'absolute', width, height }} resizeMode="cover" />,
      )}
      <VideoView
        player={player}
        style={{ width, height }}
        nativeControls
        contentFit="contain"
        useExoShutter={false}
        fullscreenOptions={{ enable: item.kind !== 'audio', orientation: 'landscape' }}
        allowsPictureInPicture={false}
      />
      {nIf(
        failed,
        <View className="absolute inset-0 items-center justify-center gap-2 bg-black/90 px-6">
          <MaterialIcons name="error-outline" size={36} color="#fca5a5" />
          <NouText className="text-center text-sm font-semibold text-white">{t('offline.playError')}</NouText>
        </View>,
      )}
    </View>
  )
}

export const OfflinePlayer = ({ list, index: startIndex }: { list: OfflineVideo[]; index: number }) => {
  const [index, setIndex] = useState(startIndex)
  const { width: screenWidth } = useWindowDimensions()
  const width = Math.min(screenWidth, 900)
  const item = list[index] ?? list[0]
  const next = list.slice(index + 1)

  // Atrás del teléfono: cerrar el reproductor, no toda la pantalla de descargas.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => sub.remove()
  }, [])

  if (!item) return null

  return (
    <View className="absolute inset-0 bg-zinc-950" style={{ zIndex: 50, elevation: 50 }}>
      <SafeAreaView className="flex-1" edges={['top', 'bottom']}>
        <View className="flex-row items-center gap-3 px-3 py-2">
          <Pressable
            onPress={close}
            hitSlop={8}
            className="h-10 w-10 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
          >
            <MaterialIcons name="keyboard-arrow-down" size={28} color="white" />
          </Pressable>
          <NouText className="flex-1 text-sm font-semibold text-white/80">{t('offline.title')}</NouText>
          <View className="flex-row items-center gap-1 rounded-full px-3 py-1" style={{ backgroundColor: '#ff003333' }}>
            <MaterialIcons name="offline-pin" size={14} color={RED} />
            <NouText className="text-xs font-semibold" style={{ color: RED }}>
              {t('offline.noInternetBadge')}
            </NouText>
          </View>
        </View>

        <View style={{ alignItems: 'center' }}>
          <PlayerBox key={item.id} item={item} width={width} onEnded={() => index + 1 < list.length && setIndex(index + 1)} />
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          <View className="gap-1 px-4 pt-4">
            <NouText className="text-lg font-bold leading-6 text-white" numberOfLines={3}>
              {item.title}
            </NouText>
            {nIf(!!item.channel, <NouText className="text-sm text-zinc-400">{item.channel}</NouText>)}
          </View>

          {nIf(
            list.length > 1,
            <View className="flex-row items-center justify-center gap-6 pt-4">
              <Pressable
                disabled={index === 0}
                onPress={() => setIndex(index - 1)}
                className="h-12 w-12 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
                style={{ opacity: index === 0 ? 0.35 : 1 }}
              >
                <MaterialIcons name="skip-previous" size={28} color="white" />
              </Pressable>
              <NouText className="text-sm text-zinc-400">
                {index + 1} / {list.length}
              </NouText>
              <Pressable
                disabled={index + 1 >= list.length}
                onPress={() => setIndex(index + 1)}
                className="h-12 w-12 items-center justify-center rounded-full active:opacity-80"
                style={{ backgroundColor: RED, opacity: index + 1 >= list.length ? 0.35 : 1 }}
              >
                <MaterialIcons name="skip-next" size={28} color="white" />
              </Pressable>
            </View>,
          )}

          {nIf(
            next.length > 0,
            <View className="gap-3 px-4 pt-6">
              <NouText className="text-base font-bold text-white">{t('offline.upNext')}</NouText>
              {next.map((v, i) => (
                <Pressable
                  key={v.id}
                  onPress={() => setIndex(index + 1 + i)}
                  className="flex-row items-center gap-3 rounded-2xl active:bg-white/10"
                >
                  <View className="overflow-hidden rounded-xl bg-zinc-800" style={{ width: 128, height: 72 }}>
                    {v.thumbnail ? (
                      <Image source={{ uri: v.thumbnail }} style={{ width: 128, height: 72 }} resizeMode="cover" />
                    ) : (
                      <View className="flex-1 items-center justify-center">
                        <MaterialIcons name={v.kind === 'audio' ? 'music-note' : 'movie'} size={28} color="#a1a1aa" />
                      </View>
                    )}
                    {nIf(
                      formatDuration(v.durationMs),
                      <View className="absolute bottom-1 right-1 rounded bg-black/80 px-1">
                        <NouText className="text-[10px] font-semibold text-white">{formatDuration(v.durationMs)}</NouText>
                      </View>,
                    )}
                  </View>
                  <View className="flex-1">
                    <NouText className="text-sm font-semibold text-white" numberOfLines={2}>
                      {v.title}
                    </NouText>
                    {nIf(!!v.channel, <NouText className="text-xs text-zinc-400">{v.channel}</NouText>)}
                  </View>
                </Pressable>
              ))}
            </View>,
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  )
}
