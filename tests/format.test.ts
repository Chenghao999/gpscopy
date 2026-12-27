import { describe, expect, it } from 'vitest'
import { formatCoords, formatDiff, parseDurationMs } from '../src/format.js'
import { isImageFile } from '../src/extensions.js'
import { relativeToBase } from '../src/resolve.js'

describe('parseDurationMs', () => {
  it('支持常见单位与组合', () => {
    expect(parseDurationMs('30m')).toBe(30 * 60_000)
    expect(parseDurationMs('2h')).toBe(2 * 3_600_000)
    expect(parseDurationMs('1h30m')).toBe(90 * 60_000)
    expect(parseDurationMs('1d')).toBe(86_400_000)
    expect(parseDurationMs('90s')).toBe(90_000)
    expect(parseDurationMs('1 d 2 h')).toBe(26 * 3_600_000)
  })

  it('纯数字按分钟，0/off/none 表示不限制', () => {
    expect(parseDurationMs('15')).toBe(15 * 60_000)
    expect(parseDurationMs('0')).toBe(0)
    expect(parseDurationMs('off')).toBe(0)
    expect(parseDurationMs('none')).toBe(0)
  })

  it('非法输入返回 null', () => {
    expect(parseDurationMs('abc')).toBeNull()
    expect(parseDurationMs('30x')).toBeNull()
    expect(parseDurationMs('30m junk')).toBeNull()
  })
})

describe('format', () => {
  it('格式化坐标', () => {
    expect(formatCoords(34.5765497, 112.45132)).toBe('34.576550, 112.451320')
    expect(formatCoords(-33.8688, -70.6693)).toBe('-33.868800, -70.669300')
  })

  it('格式化时间差', () => {
    expect(formatDiff(15_000)).toBe('15秒')
    expect(formatDiff(10 * 60_000 + 14_000)).toBe('10分14秒')
    expect(formatDiff(2 * 3_600_000 + 5 * 60_000)).toBe('2小时05分')
    expect(formatDiff(null)).toBe('—')
  })
})

describe('extensions', () => {
  it('识别各类照片格式（大小写不敏感）', () => {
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
  it('保留相对目录结构', () => {
    expect(relativeToBase({ path: '/a/trip/raw/x.ARW', baseDir: '/a/trip' })).toBe('raw/x.ARW')
    expect(relativeToBase({ path: '/a/x.ARW', baseDir: '/a' })).toBe('x.ARW')
  })
  it('baseDir 不包含文件时退回文件名', () => {
    expect(relativeToBase({ path: '/a/b/x.ARW', baseDir: '/other' })).toBe('x.ARW')
  })
})
