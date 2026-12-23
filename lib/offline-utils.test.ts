import { describe, expect, test } from 'bun:test'
import {
  formatAddedAt,
  formatBytes,
  formatDuration,
  isOfflineError,
  kindOf,
  newFromScan,
  shouldOpenOnCheck,
  sameFile,
  titleFromFileName,
  upsertOffline,
  type OfflineVideo,
} from './offline-utils'

const item = (id: string, addedAt: number): OfflineVideo => ({
  id,
  url: '',
  videoId: '',
  title: id,
  channel: '',
  thumbnail: '',
  durationMs: 0,
  size: 0,
  mime: 'video/mp4',
  kind: 'video',
  addedAt,
})

describe('offline-utils', () => {
  test('titleFromFileName quita el formato y la extensión', () => {
    expect(titleFromFileName('Mi video [137+140].mp4')).toBe('Mi video')
    expect(titleFromFileName('Canción (Live) [251] (1).webm')).toBe('Canción (Live)')
    expect(titleFromFileName('Audio [bestaudio].mp3')).toBe('Audio')
    expect(titleFromFileName('sin formato.mp4')).toBe('sin formato')
    expect(titleFromFileName('[raro].mp4')).toBe('[raro]')
  })

  test('kindOf', () => {
    expect(kindOf('audio/mpeg', 'a.mp3')).toBe('audio')
    expect(kindOf('video/mp4', 'a.mp4')).toBe('video')
    expect(kindOf('video/webm', 'a.webm', false)).toBe('audio')
    expect(kindOf('', 'a.m4a')).toBe('audio')
    expect(kindOf('', 'a.mkv')).toBe('video')
  })

  test('sameFile compara por número de MediaStore', () => {
    expect(sameFile('content://media/external/downloads/42', 'content://media/external_primary/downloads/42')).toBe(true)
    expect(sameFile('content://media/external/downloads/42', 'content://media/external/downloads/420')).toBe(false)
  })

  test('formatos', () => {
    expect(formatDuration(65_000)).toBe('1:05')
    expect(formatDuration(3_725_000)).toBe('1:02:05')
    expect(formatDuration(0)).toBe('')
    expect(formatBytes(1_500_000)).toBe('1,4 MB')
    expect(formatBytes(250 * 1024 * 1024)).toBe('250 MB')
    expect(formatBytes(3 * 1024 ** 3)).toBe('3,0 GB')
    const now = new Date(2026, 11, 18, 18, 0).getTime()
    expect(formatAddedAt(new Date(2026, 11, 18, 9, 0).getTime(), now)).toBe('Hoy')
    expect(formatAddedAt(new Date(2026, 11, 17, 23, 0).getTime(), now)).toBe('Ayer')
    expect(formatAddedAt(new Date(2026, 10, 2).getTime(), now)).toBe('2 nov')
    expect(formatAddedAt(new Date(2025, 0, 5).getTime(), now)).toBe('5 ene 2025')
  })

  test('upsert y escaneo sin duplicar', () => {
    const list = upsertOffline([item('content://media/external/downloads/1', 1)], item('content://media/external/downloads/2', 2))
    expect(list.map((x) => x.id)).toEqual(['content://media/external/downloads/2', 'content://media/external/downloads/1'])
    const again = upsertOffline(list, { ...item('content://media/external/downloads/1', 5), title: 'nuevo' })
    expect(again.length).toBe(2)
    expect(again[0].title).toBe('nuevo')
    const found = newFromScan(again, [{ uri: 'content://media/external/downloads/1' }, { uri: 'content://media/external/downloads/3' }])
    expect(found.map((x) => x.uri)).toEqual(['content://media/external/downloads/3'])
  })

  test('shouldOpenOnCheck', () => {
    // Recién abierta, aunque vaya a restaurar un video.
    expect(shouldOpenOnCheck({ opening: true, before: null, videoOpen: true })).toBe(true)
    // Volver a la app sin internet, también si ya se sabía que no había.
    expect(shouldOpenOnCheck({ opening: true, before: false, videoOpen: false })).toBe(true)
    expect(shouldOpenOnCheck({ opening: true, before: true, videoOpen: false })).toBe(true)
    // Con un video abierto, o a mitad de uso, no interrumpe.
    expect(shouldOpenOnCheck({ opening: true, before: true, videoOpen: true })).toBe(false)
    expect(shouldOpenOnCheck({ opening: false, before: true, videoOpen: false })).toBe(false)
    expect(shouldOpenOnCheck({ opening: false, before: false, videoOpen: false })).toBe(false)
  })

  test('isOfflineError', () => {
    expect(isOfflineError('net::ERR_INTERNET_DISCONNECTED')).toBe(true)
    expect(isOfflineError('net::ERR_NAME_NOT_RESOLVED')).toBe(true)
    expect(isOfflineError('HTTP 500')).toBe(false)
    expect(isOfflineError(undefined)).toBe(false)
  })
})
