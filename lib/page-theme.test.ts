import { describe, expect, it } from 'bun:test'
import { prefWithTheme, readPref } from './page-theme'

describe('prefWithTheme', () => {
  it('sets dark on an empty preference, and light needs nothing', () => {
    expect(prefWithTheme('', 'dark')).toBe('f6=400')
    expect(prefWithTheme('', 'light')).toBe('')
  })
  it('keeps every other preference and flag', () => {
    expect(prefWithTheme('tz=America.Guayaquil&f6=40000000&f5=30000&hl=es', 'dark')).toBe(
      'tz=America.Guayaquil&f6=40000400&f5=30000&hl=es',
    )
    expect(prefWithTheme('tz=UTC&f6=40080400&f7=100', 'light')).toBe('tz=UTC&f6=40000000&f7=100')
  })
  it('clears a manual choice made in YouTube', () => {
    expect(prefWithTheme('f6=80000&f7=100', 'dark')).toBe('f6=400&f7=100')
    expect(prefWithTheme('f7=100&f6=80400', 'light')).toBe('f7=100')
  })
  it('is stable, including the top bit and odd values', () => {
    for (const pref of ['', 'f6=400', 'f6=80000400&hl=es', 'hl=es', 'f6=zz&hl=es', 'f6=&hl=es'])
      for (const theme of ['dark', 'light'] as const) {
        const once = prefWithTheme(pref, theme)
        expect(prefWithTheme(once, theme)).toBe(once)
      }
    expect(prefWithTheme('f6=80000000', 'dark')).toBe('f6=80000400')
  })
  it('reads PREF among other cookies', () => {
    expect(readPref('A=1; PREF=f6=400&hl=es; XPREF=no')).toBe('f6=400&hl=es')
    expect(readPref('A=1')).toBe('')
  })
})
