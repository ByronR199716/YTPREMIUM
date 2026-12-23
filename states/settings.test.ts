import { describe, expect, it } from 'bun:test'
import { applyYtpToolbarDefaults, getSettingsSnapshot, normalizeSettings, type SettingsSnapshot } from './settings'

const normalizePartialSettings = () => normalizeSettings<Partial<SettingsSnapshot>>({})

describe('settings', () => {
  it('defaults landscape forcing off and accepts only boolean preferences', () => {
    expect(getSettingsSnapshot({}).forceLandscape).toBe(false)
    expect(normalizePartialSettings()?.forceLandscape).toBe(false)
    for (const forceLandscape of [true, false]) {
      expect(getSettingsSnapshot({ forceLandscape }).forceLandscape).toBe(forceLandscape)
      expect(normalizeSettings({ forceLandscape }).forceLandscape).toBe(forceLandscape)
    }
    for (const forceLandscape of ['true', 'false', 1, null]) {
      const data = { forceLandscape } as unknown as Partial<SettingsSnapshot>
      expect(getSettingsSnapshot(data).forceLandscape).toBe(false)
      expect(normalizeSettings(data)?.forceLandscape).toBe(false)
    }
  })

  it('keeps proxy credentials out of backup and sync snapshots', () => {
    const snapshot = getSettingsSnapshot({ proxyUsername: 'device user', proxyPassword: 'device password' })
    expect(snapshot).not.toHaveProperty('proxyUsername')
    expect(snapshot).not.toHaveProperty('proxyPassword')
  })

  it('defaults disable autoplay off in snapshots and persisted settings', () => {
    expect(getSettingsSnapshot({}).disableAutoplay).toBe(false)
    expect(normalizePartialSettings()?.disableAutoplay).toBe(false)
  })

  it('preserves boolean disable autoplay preferences and rejects invalid values', () => {
    for (const disableAutoplay of [true, false]) {
      expect(getSettingsSnapshot({ disableAutoplay }).disableAutoplay).toBe(disableAutoplay)
      expect(normalizeSettings({ disableAutoplay }).disableAutoplay).toBe(disableAutoplay)
    }
    for (const disableAutoplay of ['true', 1, null]) {
      const data = { disableAutoplay } as unknown as Partial<SettingsSnapshot>
      expect(getSettingsSnapshot(data).disableAutoplay).toBe(false)
      expect(normalizeSettings(data)?.disableAutoplay).toBe(false)
    }
  })

  it('defaults original video title setting off in snapshots', () => {
    expect(getSettingsSnapshot({}).showOriginalVideoTitle).toBe(false)
  })

  // YTPremium: en el celular "Mostrar No me gusta" viene activado.
  it('defaults show dislikes setting on in snapshots', () => {
    expect(getSettingsSnapshot({}).showDislikes).toBe(true)
  })

  it('defaults desktop sidebar autohide setting off in snapshots', () => {
    expect(getSettingsSnapshot({}).autoHideSidebar).toBe(false)
  })

  it('defaults pull to refresh setting on in snapshots', () => {
    expect(getSettingsSnapshot({}).pullToRefreshEnabled).toBe(true)
  })

  it('defaults text zoom to 100 in snapshots', () => {
    expect(getSettingsSnapshot({}).defaultZoom).toBe(100)
  })

  it('defaults double-tap translation off with no target language', () => {
    expect(getSettingsSnapshot({}).translateComments).toBe(false)
    expect(getSettingsSnapshot({}).translationTargetLanguage).toBeNull()
  })

  it('normalizes missing original video title setting to false', () => {
    const settings = normalizePartialSettings()
    expect(settings?.showOriginalVideoTitle).toBe(false)
  })

  it('normalizes missing show dislikes setting to true', () => {
    const settings = normalizePartialSettings()
    expect(settings?.showDislikes).toBe(true)
  })

  it('normalizes missing desktop sidebar autohide setting to false', () => {
    const settings = normalizePartialSettings()
    expect(settings?.autoHideSidebar).toBe(false)
  })

  it('normalizes missing pull to refresh setting to true', () => {
    const settings = normalizePartialSettings()
    expect(settings?.pullToRefreshEnabled).toBe(true)
  })

  it('normalizes missing text zoom to 100', () => {
    const settings = normalizePartialSettings()
    expect(settings?.defaultZoom).toBe(100)
  })

  it('normalizes invalid double-tap translation settings', () => {
    const settings = normalizeSettings<Partial<SettingsSnapshot>>({
      translateComments: undefined,
      translationTargetLanguage: '   ',
    })
    expect(settings?.translateComments).toBe(false)
    expect(settings?.translationTargetLanguage).toBeNull()
  })

  it('carries the old mini player corner over to a position', () => {
    const settings = normalizeSettings({ miniPlayerCorner: 'top-left' } as Partial<SettingsSnapshot>)
    expect(settings?.miniPlayerPosition).toEqual({ x: 0, y: 0 })
    expect(getSettingsSnapshot({}).miniPlayerPosition).toEqual({ x: 1, y: 1 })
  })

  it('clamps an out-of-range mini player position', () => {
    const settings = normalizeSettings<Partial<SettingsSnapshot>>({ miniPlayerPosition: { x: 2, y: -1 } })
    expect(settings?.miniPlayerPosition).toEqual({ x: 1, y: 0 })
  })
})

describe('YTPremium mobile defaults', () => {
  it('uses the owner-chosen defaults for a fresh install', () => {
    const s = getSettingsSnapshot({})
    expect(s.headerPosition).toBe('bottom')
    expect(s.autoHideHeader).toBe(false)
    expect(s.hideToolbarWhenScrolled).toBe(false)
    expect(s.doubleTapToToggleHeader).toBe(true)
    expect(s.showBackButtonInHeader).toBe(true)
    expect(s.showForwardButtonInHeader).toBe(false)
    expect(s.showReloadButtonInHeader).toBe(true)
    expect(s.showLibraryButtonInHeader).toBe(false)
    expect(s.showStarButtonInHeader).toBe(false)
    expect(s.feedsEnabled).toBe(false)
    expect(s.hideShorts).toBe(false)
    expect(s.miniPlayer).toBe(true)
    expect(s.pictureInPicture).toBe(true)
    expect(s.showDislikes).toBe(true)
    expect(s.sponsorBlock).toBe(true)
    expect(s.blockAds).toBe(true)
    expect(s.toolbarMenuButtons).toEqual([])
  })

  it('keeps a value the user already chose', () => {
    const s = getSettingsSnapshot({ headerPosition: 'top', miniPlayer: false, hideShorts: true })
    expect(s.headerPosition).toBe('top')
    expect(s.miniPlayer).toBe(false)
    expect(s.hideShorts).toBe(true)
  })
})

describe('YTPremium toolbar defaults (2026-12-19)', () => {
  it('applies them once to an existing install', () => {
    const old = {
      headerPosition: 'top',
      autoHideHeader: true,
      hideToolbarWhenScrolled: true,
      doubleTapToToggleHeader: false,
      showBackButtonInHeader: false,
      showForwardButtonInHeader: false,
      showReloadButtonInHeader: false,
      miniPlayer: false,
    } as const
    const s = applyYtpToolbarDefaults({ ...old }) as Record<string, unknown>
    expect(s.headerPosition).toBe('bottom')
    expect(s.autoHideHeader).toBe(false)
    expect(s.hideToolbarWhenScrolled).toBe(false)
    expect(s.doubleTapToToggleHeader).toBe(true)
    expect(s.showBackButtonInHeader).toBe(true)
    expect(s.showForwardButtonInHeader).toBe(false)
    expect(s.showReloadButtonInHeader).toBe(true)
    expect(s.miniPlayer).toBe(false)
    expect(s.ytpToolbarDefaults2026).toBe(true)
  })

  it('respects later changes', () => {
    const s = applyYtpToolbarDefaults({ ytpToolbarDefaults2026: true, headerPosition: 'top', autoHideHeader: true })
    expect(s?.headerPosition).toBe('top')
    expect(s?.autoHideHeader).toBe(true)
  })
})
