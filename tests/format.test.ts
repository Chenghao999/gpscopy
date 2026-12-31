import * as path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { formatCoords, formatDiff, parseDurationMs } from '../src/core/format.js'
import { isImageFile } from '../src/core/extensions.js'
import { relativeToBase } from '../src/core/resolve.js'
import { setLocale } from '../src/i18n/index.js'

afterEach(() => {
  setLocale('en')
})

describe('parseDurationMs', () => {
  it('supports common units and combinations', () => {
    expect(parseDurationMs('30m')).toBe(30 * 60_000)
    expect(parseDurationMs('2h')).toBe(2 * 3_600_000)
    expect(parseDurationMs('1h30m')).toBe(90 * 60_000)
    expect(parseDurationMs('1d')).toBe(86_400_000)
    expect(parseDurationMs('90s')).toBe(90_000)
    expect(parseDurationMs('1 d 2 h')).toBe(26 * 3_600_000)
  })

  it('treats a bare number as minutes, and 0/off/none as no limit', () => {
    expect(parseDurationMs('15')).toBe(15 * 60_000)
    expect(parseDurationMs('0')).toBe(0)
    expect(parseDurationMs('off')).toBe(0)
    expect(parseDurationMs('none')).toBe(0)
  })

  it('returns null for invalid input', () => {
    expect(parseDurationMs('abc')).toBeNull()
    expect(parseDurationMs('30x')).toBeNull()
    expect(parseDurationMs('30m junk')).toBeNull()
  })
})

describe('format', () => {
  it('formats coordinates', () => {
    expect(formatCoords(34.5765497, 112.45132)).toBe('34.576550, 112.451320')
    expect(formatCoords(-33.8688, -70.6693)).toBe('-33.868800, -70.669300')
  })

  it('formats time differences in English (default locale)', () => {
    expect(formatDiff(15_000)).toBe('15s')
    expect(formatDiff(10 * 60_000 + 14_000)).toBe('10m14s')
    expect(formatDiff(2 * 3_600_000 + 5 * 60_000)).toBe('2h05m')
    expect(formatDiff(null)).toBe('—')
  })

  it('formats time differences in Chinese (zh-CN translation)', () => {
    setLocale('zh-CN')
    expect(formatDiff(15_000)).toBe('15秒')
    expect(formatDiff(10 * 60_000 + 14_000)).toBe('10分14秒')
    expect(formatDiff(2 * 3_600_000 + 5 * 60_000)).toBe('2小时05分')
    expect(formatDiff(null)).toBe('—')
  })
})

describe('extensions', () => {
  it('recognizes photo formats (case-insensitive)', () => {
    for (const f of [
      'A7V08371.ARW', 'IMG_0841.CR3', 'DSC02563.HIF', 'IMG_4150.HEIC',
      'x.heif', 'x.avif', 'x.NEF', 'x.RAF', 'x.DNG', 'x.JPG', 'x.jpeg',
      'x.tif', 'x.png'
    ]) {
      expect(isImageFile(f), f).toBe(true)
    }
    for (const f of ['notes.txt', 'video.mp4', 'x.arw.bak', '.DS_Store']) {
      expect(isImageFile(f), f).toBe(false)
    }
  })
})

describe('relativeToBase', () => {
  it('preserves the relative directory structure', () => {
    expect(relativeToBase({ path: '/a/trip/raw/x.ARW', baseDir: '/a/trip' })).toBe(path.join('raw', 'x.ARW'))
    expect(relativeToBase({ path: '/a/x.ARW', baseDir: '/a' })).toBe('x.ARW')
  })
  it('falls back to the filename when baseDir does not contain the file', () => {
    expect(relativeToBase({ path: '/a/b/x.ARW', baseDir: '/other' })).toBe('x.ARW')
  })
})
