import { observable } from '@legendapp/state'
import { syncObservable } from '@legendapp/state/sync'
import { ObservablePersistMMKV } from '@legendapp/state/persist-plugins/mmkv'
import { isWeb } from '@/lib/utils'
import { normalizeI18nLanguage, type SupportedI18nLanguage } from '@/lib/i18n'
import type { DownloadPreset } from '@/lib/download-format'
import {
  defaultToolbarButtonOrder,
  sanitizeToolbarButtonOrder,
  sanitizeToolbarMenuButtons,
  type MenuToolbarButtonId,
  type ToolbarButtonId,
} from '@/lib/toolbar-buttons'

/*
 * YTPremium: valores con los que se instala la app en el celular (elegidos por el dueño, 2026-10-11).
 * Solo cuentan en una instalación nueva, tras el arranque limpio (lib/clean-start.ts) o si el
 * cliente nunca tocó esa opción. En la PC (isWeb) se dejan los de NouTube.
 */
const MOBILE = !isWeb
const DEFAULT_HEADER_POSITION: 'top' | 'bottom' = MOBILE ? 'bottom' : 'top'
// 2026-12-19 (dueño): barra fija abajo, doble toque para ocultarla y botones Atrás/Recargar
// (2026-12-22: sin Adelante por defecto).
const DEFAULT_AUTO_HIDE_HEADER = false
const DEFAULT_DOUBLE_TAP_HEADER = MOBILE
const DEFAULT_NAV_BUTTONS = MOBILE
// 2026-12-23 (dueño): oscuro de fábrica también en el celular.
const DEFAULT_THEME = 'dark' as null | 'dark' | 'light'
const DEFAULT_TOOLBAR_LIBRARY_STAR = !MOBILE
const DEFAULT_FEEDS_ENABLED = !MOBILE
const DEFAULT_HIDE_SHORTS = !MOBILE
const DEFAULT_MINI_PLAYER = MOBILE
const DEFAULT_PICTURE_IN_PICTURE = MOBILE
const DEFAULT_SHOW_DISLIKES = MOBILE

export interface SettingsSnapshot {
  language: SupportedI18nLanguage | null
  home: 'yt' | 'yt-music'

  autoHideHeader: boolean
  autoHideSidebar: boolean
  doubleTapToToggleHeader: boolean
  translateComments: boolean
  translationTargetLanguage: string | null
  hideToolbarWhenScrolled: boolean
  headerPosition: 'top' | 'bottom'
  feedsEnabled: boolean
  feedNotificationsEnabled: boolean
  // Community posts are scraped from each channel's Posts tab, so they are opt-in.
  feedPosts: boolean
  hideShorts: boolean
  hideShortsInNavbar: boolean
  hideMixPlaylist: boolean
  keepHistory: boolean
  replaceWatchNavigation: boolean
  forceLandscape: boolean
  miniPlayer: boolean
  // Where the mini player was last dropped, as fractions of the room it can
  // move in, so it lands in the same spot after a rotation or resize.
  miniPlayerPosition: { x: number; y: number }
  pictureInPicture: boolean
  preferH264: boolean
  clickbaitThumbnail: 'default' | 'hq1' | 'hq2' | 'hq3'
  playbackRate: number
  playbackQuality: string
  loopVideo: boolean
  disableAutoplay: boolean
  restoreOnStart: boolean
  openQueueOnLaunch: boolean
  pullToRefreshEnabled: boolean
  sponsorBlock: boolean
  blockAds: boolean
  discordPresence: boolean
  showDislikes: boolean
  showOriginalVideoTitle: boolean
  useSystemCaptionStyle: boolean
  showBackButtonInHeader: boolean
  showForwardButtonInHeader: boolean
  showHomeButtonInHeader: boolean
  showHistoryButtonInHeader: boolean
  showReloadButtonInHeader: boolean
  showPlaybackSpeedControl: boolean
  showPlaybackQualityControl: boolean
  showSleepTimerButtonInHeader: boolean
  showLibraryButtonInHeader: boolean
  showStarButtonInHeader: boolean
  showQueueButtonInHeader: boolean
  showScriptsButtonInHeader: boolean
  showLoopButtonInHeader: boolean
  showDownloadButtonInHeader: boolean
  // Order of the leading toolbar buttons (Android), and the ⋮ menu entries shown there.
  toolbarButtonOrder: ToolbarButtonId[]
  toolbarMenuButtons: MenuToolbarButtonId[]
  showMediaNotificationPrevButton: boolean
  showMediaNotificationNextButton: boolean
  showMediaNotificationRewindButton: boolean
  showMediaNotificationForwardButton: boolean
  showMediaNotificationSpeedButton: boolean
  showMediaNotificationCloseButton: boolean
  userAgent: string
  desktopMode: boolean
  desktopModeYT: boolean
  defaultZoom: number
  theme: null | 'dark' | 'light'
  dynamicColor: boolean
  proxyEnabled: boolean
  proxyType: 'http' | 'socks'
  proxyHost: string
  proxyPort: string
}

interface Store extends SettingsSnapshot {
  // Credentials stay on this device; snapshots used by sync/backups omit them.
  proxyUsername: string
  proxyPassword: string
  /** YTPremium: ya se aplicó una vez la barra de 2026-12-19 a esta instalación. */
  ytpToolbarDefaults2026: boolean
  downloadPath: string
  downloadUseCookies: boolean
  downloadPresets: DownloadPreset[]
  lastYtDlpUpdate: number
  setLanguage: (language: SupportedI18nLanguage | null) => void
  isYTMusic: () => boolean
}

const clampFraction = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback

/* Earlier versions only snapped to corners; carry that choice over. */
const getMiniPlayerPosition = (value: Partial<Store> | undefined): SettingsSnapshot['miniPlayerPosition'] => {
  const corner = (value as { miniPlayerCorner?: unknown } | undefined)?.miniPlayerCorner
  const fallback = {
    x: typeof corner === 'string' && corner.endsWith('left') ? 0 : 1,
    y: typeof corner === 'string' && corner.startsWith('top') ? 0 : 1,
  }
  const position = value?.miniPlayerPosition
  return {
    x: clampFraction(position?.x, fallback.x),
    y: clampFraction(position?.y, fallback.y),
  }
}

export const normalizeSettings = <T extends Partial<SettingsSnapshot> | undefined>(data: T) => {
  if (!data) {
    return data
  }
  data.language = normalizeI18nLanguage(data.language)
  if (typeof data.forceLandscape !== 'boolean') {
    data.forceLandscape = false
  }
  if (data.headerPosition !== 'top' && data.headerPosition !== 'bottom') {
    data.headerPosition = DEFAULT_HEADER_POSITION
  }
  if (typeof data.showHomeButtonInHeader !== 'boolean') {
    data.showHomeButtonInHeader = false
  }
  if (typeof data.showHistoryButtonInHeader !== 'boolean') {
    data.showHistoryButtonInHeader = false
  }
  if (typeof data.showBackButtonInHeader !== 'boolean') {
    data.showBackButtonInHeader = DEFAULT_NAV_BUTTONS
  }
  if (typeof data.showForwardButtonInHeader !== 'boolean') {
    data.showForwardButtonInHeader = false
  }
  if (typeof data.showReloadButtonInHeader !== 'boolean') {
    data.showReloadButtonInHeader = DEFAULT_NAV_BUTTONS
  }
  if (typeof data.playbackQuality !== 'string') {
    data.playbackQuality = 'auto'
  }
  if (typeof data.disableAutoplay !== 'boolean') {
    data.disableAutoplay = false
  }
  if (typeof data.showPlaybackQualityControl !== 'boolean') {
    data.showPlaybackQualityControl = false
  }
  if (typeof data.showSleepTimerButtonInHeader !== 'boolean') {
    data.showSleepTimerButtonInHeader = false
  }
  if (typeof data.showLibraryButtonInHeader !== 'boolean') {
    data.showLibraryButtonInHeader = DEFAULT_TOOLBAR_LIBRARY_STAR
  }
  if (typeof data.showStarButtonInHeader !== 'boolean') {
    data.showStarButtonInHeader = DEFAULT_TOOLBAR_LIBRARY_STAR
  }
  if (typeof data.showQueueButtonInHeader !== 'boolean') {
    data.showQueueButtonInHeader = true
  }
  if (typeof data.showScriptsButtonInHeader !== 'boolean') {
    data.showScriptsButtonInHeader = true
  }
  if (typeof data.loopVideo !== 'boolean') {
    data.loopVideo = false
  }
  if (typeof data.showLoopButtonInHeader !== 'boolean') {
    data.showLoopButtonInHeader = false
  }
  if (typeof data.showDownloadButtonInHeader !== 'boolean') {
    data.showDownloadButtonInHeader = true
  }
  data.toolbarButtonOrder = sanitizeToolbarButtonOrder(data.toolbarButtonOrder)
  data.toolbarMenuButtons = sanitizeToolbarMenuButtons(data.toolbarMenuButtons)
  if (typeof data.showMediaNotificationPrevButton !== 'boolean') {
    data.showMediaNotificationPrevButton = true
  }
  if (typeof data.showMediaNotificationNextButton !== 'boolean') {
    data.showMediaNotificationNextButton = true
  }
  if (typeof data.showMediaNotificationRewindButton !== 'boolean') {
    data.showMediaNotificationRewindButton = true
  }
  if (typeof data.showMediaNotificationForwardButton !== 'boolean') {
    data.showMediaNotificationForwardButton = true
  }
  if (typeof data.showMediaNotificationSpeedButton !== 'boolean') {
    data.showMediaNotificationSpeedButton = false
  }
  if (typeof data.showMediaNotificationCloseButton !== 'boolean') {
    data.showMediaNotificationCloseButton = false
  }
  if (typeof data.blockAds !== 'boolean') {
    data.blockAds = true
  }
  if (typeof data.discordPresence !== 'boolean') {
    data.discordPresence = false
  }
  if (typeof data.showDislikes !== 'boolean') {
    data.showDislikes = DEFAULT_SHOW_DISLIKES
  }
  if (typeof data.showOriginalVideoTitle !== 'boolean') {
    data.showOriginalVideoTitle = false
  }
  if (typeof data.useSystemCaptionStyle !== 'boolean') {
    data.useSystemCaptionStyle = false
  }
  if (typeof data.autoHideSidebar !== 'boolean') {
    data.autoHideSidebar = false
  }
  if (typeof data.doubleTapToToggleHeader !== 'boolean') {
    data.doubleTapToToggleHeader = DEFAULT_DOUBLE_TAP_HEADER
  }
  if (typeof data.translateComments !== 'boolean') {
    data.translateComments = false
  }
  if (typeof data.translationTargetLanguage !== 'string' || !data.translationTargetLanguage.trim()) {
    data.translationTargetLanguage = null
  }
  if (typeof data.pullToRefreshEnabled !== 'boolean') {
    data.pullToRefreshEnabled = true
  }
  if (typeof data.replaceWatchNavigation !== 'boolean') {
    data.replaceWatchNavigation = false
  }
  if (typeof data.miniPlayer !== 'boolean') {
    data.miniPlayer = DEFAULT_MINI_PLAYER
  }
  // PlayerFrame reads this one straight out of the store and does arithmetic
  // on it, so anything unexpected has to be replaced, not defaulted.
  data.miniPlayerPosition = getMiniPlayerPosition(data)
  delete (data as { miniPlayerCorner?: unknown }).miniPlayerCorner
  if (typeof data.pictureInPicture !== 'boolean') {
    data.pictureInPicture = DEFAULT_PICTURE_IN_PICTURE
  }
  if (typeof data.proxyEnabled !== 'boolean') {
    data.proxyEnabled = false
  }
  if (data.proxyType !== 'http' && data.proxyType !== 'socks') {
    data.proxyType = 'http'
  }
  if (typeof data.proxyHost !== 'string') {
    data.proxyHost = ''
  }
  if (typeof data.proxyPort !== 'string') {
    data.proxyPort = ''
  }
  if (typeof data.defaultZoom !== 'number') {
    data.defaultZoom = 100
  }
  return data
}

/**
 * YTPremium (2026-12-19): aplica UNA vez en el celular la barra elegida por el dueño, también a
 * quien ya tenía la app. Después, lo que el cliente cambie se respeta.
 */
export const applyYtpToolbarDefaults = <T extends Partial<Store> | undefined>(data: T): T => {
  if (!data || !MOBILE || data.ytpToolbarDefaults2026 === true) return data
  data.headerPosition = 'bottom'
  data.autoHideHeader = false
  data.hideToolbarWhenScrolled = false
  data.doubleTapToToggleHeader = true
  data.showBackButtonInHeader = true
  data.showForwardButtonInHeader = false
  data.showReloadButtonInHeader = true
  data.ytpToolbarDefaults2026 = true
  return data
}

export const getSettingsSnapshot = (value: Partial<Store> | undefined = settings$.get()): SettingsSnapshot => ({
  language: normalizeI18nLanguage(value?.language),
  home: value?.home === 'yt-music' ? 'yt-music' : 'yt',

  autoHideHeader: typeof value?.autoHideHeader === 'boolean' ? value.autoHideHeader : DEFAULT_AUTO_HIDE_HEADER,
  autoHideSidebar: Boolean(value?.autoHideSidebar),
  doubleTapToToggleHeader:
    typeof value?.doubleTapToToggleHeader === 'boolean' ? value.doubleTapToToggleHeader : DEFAULT_DOUBLE_TAP_HEADER,
  translateComments: Boolean(value?.translateComments),
  translationTargetLanguage:
    typeof value?.translationTargetLanguage === 'string' && value.translationTargetLanguage.trim()
      ? value.translationTargetLanguage
      : null,
  hideToolbarWhenScrolled: Boolean(value?.hideToolbarWhenScrolled),
  headerPosition:
    value?.headerPosition === 'bottom' || value?.headerPosition === 'top'
      ? value.headerPosition
      : DEFAULT_HEADER_POSITION,
  feedsEnabled: typeof value?.feedsEnabled === 'boolean' ? value.feedsEnabled : DEFAULT_FEEDS_ENABLED,
  feedNotificationsEnabled: Boolean(value?.feedNotificationsEnabled),
  feedPosts: Boolean(value?.feedPosts),
  hideShorts: typeof value?.hideShorts === 'boolean' ? value.hideShorts : DEFAULT_HIDE_SHORTS,
  hideShortsInNavbar: Boolean(value?.hideShortsInNavbar),
  hideMixPlaylist: Boolean(value?.hideMixPlaylist),
  keepHistory: typeof value?.keepHistory === 'boolean' ? value.keepHistory : true,
  replaceWatchNavigation: Boolean(value?.replaceWatchNavigation),
  forceLandscape: value?.forceLandscape === true,
  miniPlayer: typeof value?.miniPlayer === 'boolean' ? value.miniPlayer : DEFAULT_MINI_PLAYER,
  miniPlayerPosition: getMiniPlayerPosition(value),
  pictureInPicture: typeof value?.pictureInPicture === 'boolean' ? value.pictureInPicture : DEFAULT_PICTURE_IN_PICTURE,
  preferH264: Boolean(value?.preferH264),
  clickbaitThumbnail: ['hq1', 'hq2', 'hq3'].includes(value?.clickbaitThumbnail || '')
    ? (value?.clickbaitThumbnail as SettingsSnapshot['clickbaitThumbnail'])
    : 'default',
  playbackRate: typeof value?.playbackRate === 'number' ? value.playbackRate : 1,
  playbackQuality: typeof value?.playbackQuality === 'string' ? value.playbackQuality : 'auto',
  disableAutoplay: typeof value?.disableAutoplay === 'boolean' ? value.disableAutoplay : false,
  restoreOnStart: typeof value?.restoreOnStart === 'boolean' ? value.restoreOnStart : false,
  openQueueOnLaunch: typeof value?.openQueueOnLaunch === 'boolean' ? value.openQueueOnLaunch : false,
  pullToRefreshEnabled: typeof value?.pullToRefreshEnabled === 'boolean' ? value.pullToRefreshEnabled : true,
  sponsorBlock: typeof value?.sponsorBlock === 'boolean' ? value.sponsorBlock : true,
  blockAds: typeof value?.blockAds === 'boolean' ? value.blockAds : true,
  discordPresence: Boolean(value?.discordPresence),
  showDislikes: typeof value?.showDislikes === 'boolean' ? value.showDislikes : DEFAULT_SHOW_DISLIKES,
  showOriginalVideoTitle: Boolean(value?.showOriginalVideoTitle),
  useSystemCaptionStyle: Boolean(value?.useSystemCaptionStyle),
  showBackButtonInHeader:
    typeof value?.showBackButtonInHeader === 'boolean' ? value.showBackButtonInHeader : DEFAULT_NAV_BUTTONS,
  showForwardButtonInHeader:
    typeof value?.showForwardButtonInHeader === 'boolean' ? value.showForwardButtonInHeader : false,
  showHomeButtonInHeader: Boolean(value?.showHomeButtonInHeader),
  showHistoryButtonInHeader: Boolean(value?.showHistoryButtonInHeader),
  showReloadButtonInHeader:
    typeof value?.showReloadButtonInHeader === 'boolean' ? value.showReloadButtonInHeader : DEFAULT_NAV_BUTTONS,
  showPlaybackSpeedControl: Boolean(value?.showPlaybackSpeedControl),
  showPlaybackQualityControl: Boolean(value?.showPlaybackQualityControl),
  showSleepTimerButtonInHeader: Boolean(value?.showSleepTimerButtonInHeader),
  showLibraryButtonInHeader:
    typeof value?.showLibraryButtonInHeader === 'boolean'
      ? value.showLibraryButtonInHeader
      : DEFAULT_TOOLBAR_LIBRARY_STAR,
  showStarButtonInHeader:
    typeof value?.showStarButtonInHeader === 'boolean' ? value.showStarButtonInHeader : DEFAULT_TOOLBAR_LIBRARY_STAR,
  showQueueButtonInHeader: typeof value?.showQueueButtonInHeader === 'boolean' ? value.showQueueButtonInHeader : true,
  showScriptsButtonInHeader:
    typeof value?.showScriptsButtonInHeader === 'boolean' ? value.showScriptsButtonInHeader : true,
  loopVideo: Boolean(value?.loopVideo),
  showLoopButtonInHeader: Boolean(value?.showLoopButtonInHeader),
  showDownloadButtonInHeader:
    typeof value?.showDownloadButtonInHeader === 'boolean' ? value.showDownloadButtonInHeader : true,
  toolbarButtonOrder: sanitizeToolbarButtonOrder(value?.toolbarButtonOrder),
  toolbarMenuButtons: sanitizeToolbarMenuButtons(value?.toolbarMenuButtons),
  showMediaNotificationPrevButton:
    typeof value?.showMediaNotificationPrevButton === 'boolean' ? value.showMediaNotificationPrevButton : true,
  showMediaNotificationNextButton:
    typeof value?.showMediaNotificationNextButton === 'boolean' ? value.showMediaNotificationNextButton : true,
  showMediaNotificationRewindButton:
    typeof value?.showMediaNotificationRewindButton === 'boolean' ? value.showMediaNotificationRewindButton : true,
  showMediaNotificationForwardButton:
    typeof value?.showMediaNotificationForwardButton === 'boolean' ? value.showMediaNotificationForwardButton : true,
  showMediaNotificationSpeedButton: Boolean(value?.showMediaNotificationSpeedButton),
  showMediaNotificationCloseButton: Boolean(value?.showMediaNotificationCloseButton),
  userAgent: typeof value?.userAgent === 'string' ? value.userAgent : '',
  desktopMode: Boolean(value?.desktopMode),
  desktopModeYT: Boolean(value?.desktopModeYT),
  defaultZoom: typeof value?.defaultZoom === 'number' ? value.defaultZoom : 100,
  // null = "Sistema", elegido a mano; sin valor, el de fábrica.
  theme:
    value?.theme === 'dark' || value?.theme === 'light' ? value.theme : value?.theme === null ? null : DEFAULT_THEME,
  dynamicColor: typeof value?.dynamicColor === 'boolean' ? value.dynamicColor : true,
  proxyEnabled: Boolean(value?.proxyEnabled),
  proxyType: value?.proxyType === 'socks' ? 'socks' : 'http',
  proxyHost: typeof value?.proxyHost === 'string' ? value.proxyHost : '',
  proxyPort: typeof value?.proxyPort === 'string' ? value.proxyPort : '',
})

export const settings$ = observable<Store>({
  language: null,
  setLanguage: (language) => {
    settings$.language.set(normalizeI18nLanguage(language))
  },
  home: 'yt',
  isYTMusic: (): boolean => settings$.home.get() === 'yt-music',

  autoHideHeader: DEFAULT_AUTO_HIDE_HEADER,
  autoHideSidebar: false,
  doubleTapToToggleHeader: DEFAULT_DOUBLE_TAP_HEADER,
  translateComments: false,
  translationTargetLanguage: null,
  hideToolbarWhenScrolled: false,
  headerPosition: DEFAULT_HEADER_POSITION,
  feedsEnabled: DEFAULT_FEEDS_ENABLED,
  feedNotificationsEnabled: false,
  feedPosts: false,
  hideShorts: DEFAULT_HIDE_SHORTS,
  hideShortsInNavbar: false,
  hideMixPlaylist: false,
  keepHistory: true,
  replaceWatchNavigation: false,
  forceLandscape: false,
  miniPlayer: DEFAULT_MINI_PLAYER,
  miniPlayerPosition: { x: 1, y: 1 },
  pictureInPicture: DEFAULT_PICTURE_IN_PICTURE,
  preferH264: false,
  clickbaitThumbnail: 'default',
  playbackRate: 1,
  playbackQuality: 'auto',
  disableAutoplay: false,
  restoreOnStart: false,
  openQueueOnLaunch: false,
  pullToRefreshEnabled: true,
  sponsorBlock: true,
  blockAds: true,
  discordPresence: false,
  showDislikes: DEFAULT_SHOW_DISLIKES,
  showOriginalVideoTitle: false,
  useSystemCaptionStyle: false,
  showBackButtonInHeader: DEFAULT_NAV_BUTTONS,
  showForwardButtonInHeader: false,
  showHomeButtonInHeader: false,
  showHistoryButtonInHeader: false,
  showReloadButtonInHeader: DEFAULT_NAV_BUTTONS,
  showPlaybackSpeedControl: false,
  showPlaybackQualityControl: false,
  showSleepTimerButtonInHeader: false,
  showLibraryButtonInHeader: DEFAULT_TOOLBAR_LIBRARY_STAR,
  showStarButtonInHeader: DEFAULT_TOOLBAR_LIBRARY_STAR,
  showQueueButtonInHeader: true,
  showScriptsButtonInHeader: true,
  loopVideo: false,
  showLoopButtonInHeader: false,
  showDownloadButtonInHeader: true,
  toolbarButtonOrder: defaultToolbarButtonOrder,
  toolbarMenuButtons: [],
  showMediaNotificationPrevButton: true,
  showMediaNotificationNextButton: true,
  showMediaNotificationRewindButton: true,
  showMediaNotificationForwardButton: true,
  showMediaNotificationSpeedButton: false,
  showMediaNotificationCloseButton: false,
  userAgent: '',
  desktopMode: false,
  desktopModeYT: false,
  defaultZoom: 100,
  theme: DEFAULT_THEME,
  dynamicColor: true,
  proxyEnabled: false,
  proxyType: 'http',
  proxyHost: '',
  proxyPort: '',
  proxyUsername: '',
  proxyPassword: '',
  downloadPath: '',
  downloadUseCookies: false,
  downloadPresets: [],
  lastYtDlpUpdate: 0,
  ytpToolbarDefaults2026: true,
})

syncObservable(settings$, {
  persist: {
    name: 'settings',
    plugin: ObservablePersistMMKV,
    transform: {
      load: (data: Store) => applyYtpToolbarDefaults(normalizeSettings(data)),
    },
  },
})

export const ZOOM_PRESETS = [50, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300]
