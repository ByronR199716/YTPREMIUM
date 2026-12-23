import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  Modal,
  Pressable,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native'
import MaterialIcons from '@react-native-vector-icons/material-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { useValue } from '@legendapp/state/react'
import { t } from 'i18next'
import { NouText } from '../NouText'
import { offline$, offlineUi$ } from '@/states/offline'
import { deleteOffline, playOffline, refreshOffline } from '@/lib/offline'
import { OfflinePlayer } from './OfflinePlayer'
import { formatAddedAt, formatBytes, formatDuration, type OfflineVideo } from '@/lib/offline-utils'
import { clsx, nIf } from '@/lib/utils'

// YTPremium: "Mis descargas". Videos y audios guardados en el teléfono, para verlos sin internet.

const RED = '#ff0033'

type Filter = 'all' | 'video' | 'audio'

const HeroBackground = ({ id }: { id: string }) => (
  <Svg width="100%" height="100%" style={{ position: 'absolute' }} preserveAspectRatio="none">
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#ff1744" />
        <Stop offset="0.55" stopColor="#c2003a" />
        <Stop offset="1" stopColor="#4a0420" />
      </LinearGradient>
    </Defs>
    <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    <Circle cx="92%" cy="8%" r="90" fill="white" fillOpacity={0.08} />
    <Circle cx="80%" cy="105%" r="70" fill="white" fillOpacity={0.06} />
  </Svg>
)

const Chip = ({ icon, label }: { icon: React.ComponentProps<typeof MaterialIcons>['name']; label: string }) => (
  <View className="flex-row items-center gap-1 rounded-full bg-white/20 px-3 py-1">
    <MaterialIcons name={icon} size={14} color="white" />
    <NouText className="text-xs font-semibold text-white">{label}</NouText>
  </View>
)

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const Hero = ({
  items,
  onPlayAll,
  onClose,
}: {
  items: OfflineVideo[]
  onPlayAll: () => void
  onClose: () => void
}) => {
  const online = useValue(offlineUi$.online)
  const available = items.filter((x) => !x.missing)
  const videos = available.filter((x) => x.kind === 'video').length
  const audios = available.length - videos
  const total = available.reduce((sum, x) => sum + (x.size || 0), 0)
  return (
    <View className="mx-4 mt-2 overflow-hidden rounded-[28px]">
      <HeroBackground id="offlineHero" />
      <View className="gap-4 p-5">
        <View className="flex-row items-center justify-between">
          <Pressable
            onPress={onClose}
            hitSlop={8}
            className="h-10 w-10 items-center justify-center rounded-full bg-black/20 active:bg-black/40"
          >
            <MaterialIcons name="arrow-back" size={22} color="white" />
          </Pressable>
          <View className="flex-row items-center gap-1 rounded-full bg-black/25 px-3 py-1">
            <MaterialIcons name={online === false ? 'wifi-off' : 'offline-pin'} size={14} color="white" />
            <NouText className="text-xs font-semibold text-white">
              {online === false ? t('offline.noInternetBadge') : t('offline.availableOfflineBadge')}
            </NouText>
          </View>
        </View>
        <View className="flex-row items-center gap-4">
          <View className="h-16 w-16 items-center justify-center rounded-2xl bg-white/20">
            <MaterialIcons name="offline-pin" size={36} color="white" />
          </View>
          <View className="flex-1">
            <NouText className="text-[26px] font-extrabold text-white">{t('offline.title')}</NouText>
            <NouText className="text-sm text-white/80">{t('offline.tagline')}</NouText>
          </View>
        </View>
        {nIf(
          available.length > 0,
          <View className="flex-row flex-wrap gap-2">
            {nIf(videos > 0, <Chip icon="movie" label={plural(videos, 'video', 'videos')} />)}
            {nIf(audios > 0, <Chip icon="music-note" label={plural(audios, 'audio', 'audios')} />)}
            {nIf(total > 0, <Chip icon="sd-storage" label={formatBytes(total)} />)}
          </View>,
        )}
        {nIf(
          available.length > 0,
          <Pressable
            onPress={onPlayAll}
            className="flex-row items-center justify-center gap-2 rounded-full bg-white py-3 active:bg-zinc-200"
          >
            <MaterialIcons name="play-arrow" size={24} color={RED} />
            <NouText className="text-base font-bold" style={{ color: RED }}>
              {available.length > 1 ? t('offline.playAll') : t('offline.play')}
            </NouText>
          </Pressable>,
        )}
      </View>
    </View>
  )
}

const FilterChips = ({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) => {
  const options: Array<{ key: Filter; label: string }> = [
    { key: 'all', label: t('offline.filterAll') },
    { key: 'video', label: t('offline.filterVideos') },
    { key: 'audio', label: t('offline.filterAudio') },
  ]
  return (
    <View className="flex-row gap-2 px-4 pt-4">
      {options.map((o) => {
        const active = o.key === value
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            className={clsx(
              'rounded-full px-4 py-2',
              active ? 'bg-zinc-900 dark:bg-white' : 'bg-zinc-200 dark:bg-zinc-800',
            )}
          >
            <NouText
              className={clsx(
                'text-sm font-semibold',
                active ? 'text-white dark:text-zinc-900' : 'text-zinc-700 dark:text-zinc-200',
              )}
            >
              {o.label}
            </NouText>
          </Pressable>
        )
      })}
    </View>
  )
}

const Thumbnail = ({ item, progress, width }: { item: OfflineVideo; progress: number; width: number }) => {
  const gradientId = `ph${item.id.replace(/\W/g, '')}`
  const height = Math.round((width * 9) / 16)
  const duration = formatDuration(item.durationMs)
  return (
    <View className="overflow-hidden rounded-2xl bg-zinc-800" style={{ width, height }}>
      {item.thumbnail ? (
        <Image source={{ uri: item.thumbnail }} style={{ width, height }} resizeMode="cover" />
      ) : (
        <View className="flex-1 items-center justify-center">
          <Svg width="100%" height="100%" style={{ position: 'absolute' }} preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#3f3f46" />
                <Stop offset="1" stopColor="#18181b" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradientId})`} />
          </Svg>
          <MaterialIcons name={item.kind === 'audio' ? 'music-note' : 'movie'} size={44} color="#a1a1aa" />
        </View>
      )}
      {nIf(
        !item.missing,
        <View className="absolute inset-0 items-center justify-center">
          <View className="h-14 w-14 items-center justify-center rounded-full bg-black/40">
            <MaterialIcons name="play-arrow" size={36} color="white" />
          </View>
        </View>,
      )}
      {nIf(
        item.kind === 'audio',
        <View className="absolute left-2 top-2 flex-row items-center gap-1 rounded-full bg-black/70 px-2 py-0.5">
          <MaterialIcons name="headphones" size={12} color="white" />
          <NouText className="text-[11px] font-semibold text-white">{t('offline.audioBadge')}</NouText>
        </View>,
      )}
      {nIf(
        duration,
        <View className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5">
          <NouText className="text-xs font-semibold text-white">{duration}</NouText>
        </View>,
      )}
      {nIf(
        progress > 0 && !item.missing,
        <View className="absolute bottom-0 left-0 right-0 h-1 bg-white/30">
          <View className="h-1" style={{ width: `${Math.min(100, progress * 100)}%`, backgroundColor: RED }} />
        </View>,
      )}
      {nIf(
        item.missing,
        <View className="absolute inset-0 items-center justify-center gap-1 bg-black/70 px-4">
          <MaterialIcons name="error-outline" size={28} color="#fca5a5" />
          <NouText className="text-center text-sm font-semibold text-white">{t('offline.missing')}</NouText>
        </View>,
      )}
    </View>
  )
}

const OfflineCard = ({
  item,
  progress,
  width,
  onPlay,
  onMore,
}: {
  item: OfflineVideo
  progress: number
  width: number
  onPlay: () => void
  onMore: () => void
}) => {
  const isDark = useColorScheme() !== 'light'
  const meta = [item.channel, formatBytes(item.size), formatAddedAt(item.addedAt)].filter(Boolean).join(' · ')
  return (
    <Pressable onPress={item.missing ? onMore : onPlay} onLongPress={onMore} className="px-4 pt-5">
      <Thumbnail item={item} progress={progress} width={width} />
      <View className="mt-3 flex-row items-start gap-2">
        <View className="flex-1 gap-1">
          <NouText className="text-base font-semibold leading-5" numberOfLines={2}>
            {item.title}
          </NouText>
          <NouText className="text-xs text-zinc-500 dark:text-zinc-400" numberOfLines={1}>
            {meta}
          </NouText>
          {nIf(
            progress > 0 && !item.missing,
            <NouText className="text-xs font-semibold" style={{ color: RED }}>
              {t('offline.continue')}
            </NouText>,
          )}
        </View>
        <Pressable
          onPress={onMore}
          hitSlop={10}
          className="h-9 w-9 items-center justify-center rounded-full active:bg-zinc-200 dark:active:bg-zinc-800"
        >
          <MaterialIcons name="more-vert" size={22} color={isDark ? '#e4e4e7' : '#3f3f46'} />
        </Pressable>
      </View>
    </Pressable>
  )
}

const EmptyState = ({ scanning }: { scanning: boolean }) => {
  if (scanning) {
    return (
      <View className="items-center gap-3 py-16">
        <ActivityIndicator color={RED} />
        <NouText className="text-sm text-zinc-500">{t('offline.searching')}</NouText>
      </View>
    )
  }
  const steps: Array<{ icon: React.ComponentProps<typeof MaterialIcons>['name']; text: string }> = [
    { icon: 'smart-display', text: t('offline.step1') },
    { icon: 'download', text: t('offline.step2') },
    { icon: 'high-quality', text: t('offline.step3') },
  ]
  return (
    <View className="mx-4 mt-6 gap-5 rounded-[28px] bg-white p-6 dark:bg-zinc-900">
      <View className="items-center gap-2">
        <View className="h-16 w-16 items-center justify-center rounded-full" style={{ backgroundColor: '#ff003322' }}>
          <MaterialIcons name="file-download" size={34} color={RED} />
        </View>
        <NouText className="text-center text-xl font-bold">{t('offline.emptyTitle')}</NouText>
        <NouText className="text-center text-sm text-zinc-500 dark:text-zinc-400">{t('offline.emptyText')}</NouText>
      </View>
      <View className="gap-3">
        {steps.map((step, i) => (
          <View key={step.icon} className="flex-row items-center gap-3">
            <View className="h-8 w-8 items-center justify-center rounded-full" style={{ backgroundColor: RED }}>
              <NouText className="text-sm font-bold text-white">{i + 1}</NouText>
            </View>
            <MaterialIcons name={step.icon} size={20} color="#a1a1aa" />
            <NouText className="flex-1 text-sm">{step.text}</NouText>
          </View>
        ))}
      </View>
    </View>
  )
}

const ActionSheet = ({
  item,
  onPlay,
  onDelete,
  onClose,
}: {
  item: OfflineVideo
  onPlay: () => void
  onDelete: () => void
  onClose: () => void
}) => {
  const isDark = useColorScheme() !== 'light'
  const Row = ({
    icon,
    label,
    danger,
    onPress,
  }: {
    icon: React.ComponentProps<typeof MaterialIcons>['name']
    label: string
    danger?: boolean
    onPress: () => void
  }) => (
    <Pressable onPress={onPress} className="flex-row items-center gap-4 rounded-2xl px-4 py-4 active:bg-zinc-100 dark:active:bg-zinc-800">
      <MaterialIcons name={icon} size={24} color={danger ? '#ef4444' : isDark ? '#e4e4e7' : '#27272a'} />
      <NouText className={clsx('text-base font-medium', danger && 'text-red-500 dark:text-red-400')}>{label}</NouText>
    </Pressable>
  )
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable className="flex-1 justify-end bg-black/50" onPress={onClose}>
        <Pressable className="rounded-t-[28px] bg-white px-3 pb-8 pt-3 dark:bg-zinc-900" onPress={() => {}}>
          <View className="mb-2 h-1 w-10 self-center rounded-full bg-zinc-300 dark:bg-zinc-700" />
          <NouText className="px-4 pb-2 text-sm font-semibold text-zinc-500" numberOfLines={2}>
            {item.title}
          </NouText>
          {nIf(!item.missing, <Row icon="play-circle-filled" label={t('offline.play')} onPress={onPlay} />)}
          <Row
            icon={item.missing ? 'playlist-remove' : 'delete-outline'}
            label={item.missing ? t('offline.removeFromList') : t('offline.deleteFromPhone')}
            danger
            onPress={onDelete}
          />
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const OfflineScreen = ({ onClose }: { onClose: () => void }) => {
  const items = useValue(offline$.items)
  const scanning = useValue(offlineUi$.scanning)
  const [filter, setFilter] = useState<Filter>('all')
  const positions = useValue(offline$.positions)
  const playing = useValue(offlineUi$.playing)
  const reconnected = useValue(offlineUi$.reconnected)
  const [selected, setSelected] = useState<OfflineVideo | null>(null)
  const { width: screenWidth } = useWindowDimensions()
  const cardWidth = Math.min(screenWidth, 720) - 32

  const reload = useCallback(() => {
    void refreshOffline()
  }, [])

  useEffect(() => {
    reload()
    // Al volver a la app: revisar si borraron archivos desde fuera.
    const sub = AppState.addEventListener('change', (state) => state === 'active' && reload())
    return () => sub.remove()
  }, [reload])

  const hasBothKinds = items.some((x) => x.kind === 'audio') && items.some((x) => x.kind === 'video')
  const visible = useMemo(
    () => (hasBothKinds && filter !== 'all' ? items.filter((x) => x.kind === filter) : items),
    [items, filter, hasBothKinds],
  )
  const missingCount = items.filter((x) => x.missing).length

  const progressOf = (item: OfflineVideo) => {
    const p = positions[item.id]
    return p && p[1] > 0 ? p[0] / p[1] : 0
  }

  const confirmDelete = (item: OfflineVideo) => {
    setSelected(null)
    if (item.missing) {
      void deleteOffline(item)
      return
    }
    Alert.alert(t('offline.deleteTitle'), t('offline.deleteText'), [
      { text: t('buttons.cancel'), style: 'cancel' },
      {
        text: t('offline.delete'),
        style: 'destructive',
        onPress: () => {
          void deleteOffline(item).then((ok) => {
            if (!ok) Alert.alert(t('offline.title'), t('offline.deleteFailed'))
          })
        },
      },
    ])
  }

  const removeMissing = () => {
    for (const item of offline$.items.peek().filter((x) => x.missing)) void deleteOffline(item)
  }

  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => (offlineUi$.playing.peek() ? offlineUi$.playing.set(null) : onClose())}
      statusBarTranslucent={false}
    >
      <SafeAreaView className="flex-1 bg-zinc-100 dark:bg-zinc-950" edges={['top', 'bottom']}>
        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 32, alignItems: 'stretch' }}
          ListHeaderComponent={
            <View>
              {nIf(
                reconnected,
                <View className="mx-4 mb-3 mt-1 flex-row items-center gap-3 rounded-2xl bg-emerald-600 px-4 py-3">
                  <MaterialIcons name="wifi" size={22} color="white" />
                  <NouText className="flex-1 text-sm font-semibold text-white">{t('offline.reconnected')}</NouText>
                  <Pressable
                    onPress={onClose}
                    className="rounded-full bg-white px-3 py-1.5 active:bg-zinc-200"
                  >
                    <NouText className="text-xs font-bold text-emerald-700">{t('offline.backToYoutube')}</NouText>
                  </Pressable>
                </View>,
              )}
              <Hero items={items} onClose={onClose} onPlayAll={() => playOffline(visible, 0)} />
              {nIf(hasBothKinds, <FilterChips value={filter} onChange={setFilter} />)}
              {nIf(
                missingCount > 0,
                <View className="mx-4 mt-4 flex-row items-center gap-3 rounded-2xl bg-amber-100 px-4 py-3 dark:bg-amber-950/50">
                  <MaterialIcons name="info-outline" size={20} color="#d97706" />
                  <NouText className="flex-1 text-sm text-amber-900 dark:text-amber-200">
                    {missingCount === 1 ? t('offline.missingOne') : t('offline.missingMany', { count: missingCount })}
                  </NouText>
                  <Pressable onPress={removeMissing} hitSlop={8}>
                    <NouText className="text-sm font-bold text-amber-700 dark:text-amber-300">
                      {t('offline.removeFromList')}
                    </NouText>
                  </Pressable>
                </View>,
              )}
              {nIf(
                scanning && items.length > 0,
                <View className="flex-row items-center justify-center gap-2 pt-4">
                  <ActivityIndicator size="small" color={RED} />
                  <NouText className="text-xs text-zinc-500">{t('offline.searching')}</NouText>
                </View>,
              )}
            </View>
          }
          ListEmptyComponent={<EmptyState scanning={scanning && items.length === 0} />}
          renderItem={({ item }) => (
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: cardWidth + 32 }}>
                <OfflineCard
                  item={item}
                  progress={progressOf(item)}
                  width={cardWidth}
                  onPlay={() => playOffline(visible, visible.indexOf(item))}
                  onMore={() => setSelected(item)}
                />
              </View>
            </View>
          )}
        />
        {nIf(playing, playing && <OfflinePlayer list={playing.list} index={playing.index} />)}
        {nIf(
          selected,
          selected && (
            <ActionSheet
              item={selected}
              onClose={() => setSelected(null)}
              onPlay={() => {
                const item = selected
                setSelected(null)
                playOffline(visible, visible.indexOf(item))
              }}
              onDelete={() => confirmDelete(selected)}
            />
          ),
        )}
      </SafeAreaView>
    </Modal>
  )
}

export const OfflineModal = () => {
  const open = useValue(offlineUi$.open)
  if (!open) return null
  return (
    <OfflineScreen
      onClose={() => {
        offlineUi$.reconnected.set(false)
        offlineUi$.open.set(false)
      }}
    />
  )
}
