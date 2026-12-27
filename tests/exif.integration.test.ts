import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { exiftool } from 'exiftool-vendored'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { readPhoto, readPhotos, shutdownExifTool, writeGps } from '../src/exif.js'
import { applyFixes } from '../src/apply.js'
import { planFixes } from '../src/match.js'
import { collectInputs } from '../src/resolve.js'
import { hasGps, PhotoInfo } from '../src/types.js'

// 4x4 像素的最小 JPEG，避免把二进制样片提交进仓库
const TINY_JPEG_B64 =
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYzLjI0LjEwMAD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABKAAEAAAAAAAAAAAAAAAAAAAAAAQEAAAAAAAAAAAAAAAAAAAAAEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgABAAEAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8AAA//2Q=='

const temps: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpscopy-exif-'))
  temps.push(dir)
  return dir
}

async function makeJpeg(filePath: string, meta: { date?: string; lat?: number; lon?: number }): Promise<void> {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, Buffer.from(TINY_JPEG_B64, 'base64'))
  const tags: Record<string, string | number> = { Model: 'ILCE-7M5' }
  if (meta.date) tags.DateTimeOriginal = meta.date
  if (meta.lat !== undefined && meta.lon !== undefined) {
    tags.GPSLatitude = meta.lat
    tags.GPSLongitude = meta.lon
  }
  if (Object.keys(tags).length > 0) {
    await exiftool.write(filePath, tags, ['-overwrite_original'])
  }
}

beforeAll(() => {
  process.env.TZ = 'Asia/Shanghai'
})

afterEach(() => {
  for (const t of temps.splice(0)) fs.rmSync(t, { recursive: true, force: true })
})

afterAll(async () => {
  await shutdownExifTool()
})

describe('读取 EXIF', () => {
  it('读取拍摄时间、机型与经纬度（含南纬/西经的符号）', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'donor.JPG')
    await makeJpeg(file, { date: '2026:12:20 16:44:49', lat: -33.8688, lon: -70.6693 })
    const p = await readPhoto(file, dir)
    expect(p.error).toBeUndefined()
    expect(p.takenAt).not.toBeNull()
    expect(p.takenAtRaw).toContain('2026:12:20 16:44:49')
    expect(p.lat).toBeCloseTo(-33.8688, 4)
    expect(p.lon).toBeCloseTo(-70.6693, 4)
    expect(p.model).toBe('ILCE-7M5')
  })

  it('没有 GPS 的照片 lat/lon 为 null', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'plain.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07' })
    const p = await readPhoto(file, dir)
    expect(p.lat).toBeNull()
    expect(p.lon).toBeNull()
    expect(p.takenAt).not.toBeNull()
  })
})

describe('写入 GPS', () => {
  it('写入正坐标、负坐标都能读回并校验', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'target.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07' })
    const res = await writeGps(file, -33.8688, 151.2093)
    expect(res.ok).toBe(true)
    const p = await readPhoto(file, dir)
    expect(p.lat).toBeCloseTo(-33.8688, 4)
    expect(p.lon).toBeCloseTo(151.2093, 4)
  })

  it('原地模式：默认跳过已有 GPS，--overwrite 覆盖；--backup 生成 .orig', async () => {
    const dir = tempDir()
    const donorFile = path.join(dir, 'donor.JPG')
    const targetFile = path.join(dir, 'target.JPG')
    const hasFile = path.join(dir, 'has.JPG')
    await makeJpeg(donorFile, { date: '2026:12:20 16:44:49', lat: 34.57655, lon: 112.45132 })
    await makeJpeg(targetFile, { date: '2026:12:20 16:05:07' })
    await makeJpeg(hasFile, { date: '2026:12:20 16:06:07', lat: 1, lon: 2 })

    const { files } = await collectInputs([dir])
    const photos = await readPhotos(files)
    const donor = photos.find((p) => p.filename === 'donor.JPG')!
    expect(hasGps(donor)).toBe(true)

    const targets = photos.filter((p) => p.filename !== 'donor.JPG')
    const fixes = planFixes(targets, { singleDonor: donor })
    const summary = await applyFixes(fixes, { mode: 'inplace', backup: true })
    expect(summary.written).toBe(1)
    expect(summary.skipped).toBe(1)
    expect(summary.failed).toBe(0)

    const fixed = await readPhoto(targetFile, dir)
    expect(fixed.lat).toBeCloseTo(34.57655, 4)
    expect(fixed.lon).toBeCloseTo(112.45132, 4)
    expect(fs.existsSync(targetFile + '.orig')).toBe(true)
    // 备份里不应有 GPS
    const backup = await readPhoto(targetFile + '.orig', dir)
    expect(backup.lat).toBeNull()
    // 已有 GPS 的没被改动
    const untouched = await readPhoto(hasFile, dir)
    expect(untouched.lat).toBeCloseTo(1, 4)
  })

  it('复制模式：保留相对目录结构，原文件不变，已有 GPS 的原样复制', async () => {
    const dir = tempDir()
    const inDir = path.join(dir, 'in')
    const outDir = path.join(dir, 'out')
    const donorFile = path.join(inDir, 'donor.JPG')
    const targetFile = path.join(inDir, 'raw', 'target.JPG')
    const hasFile = path.join(inDir, 'jpeg', 'has.JPG')
    await makeJpeg(donorFile, { date: '2026:12:20 16:44:49', lat: 34.57655, lon: 112.45132 })
    await makeJpeg(targetFile, { date: '2026:12:20 16:05:07' })
    await makeJpeg(hasFile, { date: '2026:12:20 16:06:07', lat: 1, lon: 2 })
    const targetBefore = fs.readFileSync(targetFile)

    const { files } = await collectInputs([inDir])
    const photos = await readPhotos(files)
    const donor = photos.find((p) => p.filename === 'donor.JPG')!
    const fixes = planFixes(photos, { singleDonor: donor })
    const summary = await applyFixes(fixes, { mode: 'copy', outputDir: outDir, backup: false })
    expect(summary.written).toBe(1)
    expect(summary.copied).toBe(2)
    expect(summary.failed).toBe(0)

    // 原文件不变
    expect(fs.readFileSync(targetFile).equals(targetBefore)).toBe(true)
    // 目录结构保留
    expect(fs.existsSync(path.join(outDir, 'donor.JPG'))).toBe(true)
    expect(fs.existsSync(path.join(outDir, 'raw', 'target.JPG'))).toBe(true)
    expect(fs.existsSync(path.join(outDir, 'jpeg', 'has.JPG'))).toBe(true)
    // 副本有 GPS
    const fixed = await readPhoto(path.join(outDir, 'raw', 'target.JPG'), outDir)
    expect(fixed.lat).toBeCloseTo(34.57655, 4)
    expect(fixed.lon).toBeCloseTo(112.45132, 4)
  })

  it('复制模式目标已存在时报错，不覆盖', async () => {
    const dir = tempDir()
    const inDir = path.join(dir, 'in')
    const outDir = path.join(dir, 'out')
    await makeJpeg(path.join(inDir, 'a.JPG'), { date: '2026:12:20 16:05:07' })
    await makeJpeg(path.join(outDir, 'a.JPG'), { date: '2026:12:20 16:05:07' })
    const existing = fs.readFileSync(path.join(outDir, 'a.JPG'))
    const { files } = await collectInputs([inDir])
    const photos = await readPhotos(files)
    const donor: PhotoInfo = { ...photos[0], lat: 34.5, lon: 112.4 }
    const summary = await applyFixes(planFixes(photos, { singleDonor: donor }), {
      mode: 'copy',
      outputDir: outDir,
      backup: false
    })
    expect(summary.failed).toBe(1)
    expect(fs.readFileSync(path.join(outDir, 'a.JPG')).equals(existing)).toBe(true)
  })

  it('就近模式端到端：按时间匹配不同供体', async () => {
    const dir = tempDir()
    await makeJpeg(path.join(dir, 'd1.JPG'), { date: '2026:12:20 16:00:00', lat: 30, lon: 110 })
    await makeJpeg(path.join(dir, 't1.JPG'), { date: '2026:12:20 16:05:00' })
    await makeJpeg(path.join(dir, 'd2.JPG'), { date: '2026:12:20 17:00:00', lat: 31, lon: 111 })
    await makeJpeg(path.join(dir, 't2.JPG'), { date: '2026:12:20 16:58:00' })
    await makeJpeg(path.join(dir, 't3.JPG'), { date: '2026:12:20 20:00:00' })

    const { files } = await collectInputs([dir])
    const photos = await readPhotos(files)
    const fixes = planFixes(photos, {
      nearestDonors: photos.filter(hasGps),
      maxDiffMs: 30 * 60_000
    })
    const byName = (n: string): (typeof fixes)[number] => fixes.find((f) => f.target.filename === n)!
    expect(byName('t1.JPG').donor?.filename).toBe('d1.JPG')
    expect(byName('t2.JPG').donor?.filename).toBe('d2.JPG')
    expect(byName('t3.JPG').action).toBe('skip-too-far')
    expect(byName('d1.JPG').action).toBe('skip-has-gps')

    const summary = await applyFixes(fixes, { mode: 'inplace', backup: false })
    expect(summary.written).toBe(2)
    expect((await readPhoto(path.join(dir, 't1.JPG'), dir)).lat).toBeCloseTo(30, 4)
    expect((await readPhoto(path.join(dir, 't2.JPG'), dir)).lat).toBeCloseTo(31, 4)
    expect((await readPhoto(path.join(dir, 't3.JPG'), dir)).lat).toBeNull()
  })
})

// 可选：用真实样片跑一遍写入验证
//   GPSCOPY_TEST_ARW=/path/to/A7M5.ARW pnpm test
const realSample = process.env.GPSCOPY_TEST_ARW
describe.skipIf(!realSample)('真实样片（GPSCOPY_TEST_ARW）', () => {
  it('复制真实样片并写入 GPS 后能读回', async () => {
    const dir = tempDir()
    const dest = path.join(dir, path.basename(realSample!))
    fs.copyFileSync(realSample!, dest)
    const res = await writeGps(dest, 34.57655, 112.45132)
    expect(res.ok, res.error).toBe(true)
    const p = await readPhoto(dest, dir)
    expect(p.lat).toBeCloseTo(34.57655, 4)
    expect(p.lon).toBeCloseTo(112.45132, 4)
  })
})
