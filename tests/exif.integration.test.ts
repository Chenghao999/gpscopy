import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { exiftool } from 'exiftool-vendored'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { readPhoto, readPhotos, shutdownExifTool, writeGps } from '../src/exif/index.js'
import { applyFixes } from '../src/operations/apply.js'
import { planFixes } from '../src/operations/match.js'
import { collectInputs } from '../src/core/resolve.js'
import { hasGps, PhotoInfo } from '../src/core/types.js'

// Minimal 4x4 JPEG so binary sample files do not need to be committed to the repo
const TINY_JPEG_B64 =
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYzLjI0LjEwMAD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABKAAEAAAAAAAAAAAAAAAAAAAAAAQEAAAAAAAAAAAAAAAAAAAAAEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgABAAEAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8AAA//2Q=='

const temps: string[] = []

function rawValueOf(value: unknown): string | undefined {
  return (value as { rawValue?: string } | undefined)?.rawValue
}

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpscopy-exif-'))
  temps.push(dir)
  return dir
}

async function makeJpeg(filePath: string, meta: { date?: string; offset?: string; lat?: number; lon?: number }): Promise<void> {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, Buffer.from(TINY_JPEG_B64, 'base64'))
  const tags: Record<string, string | number> = { Model: 'ILCE-7M5' }
  if (meta.date) tags.DateTimeOriginal = meta.date
  if (meta.offset) {
    tags.OffsetTimeOriginal = meta.offset
    tags.OffsetTime = meta.offset
    tags.OffsetTimeDigitized = meta.offset
  }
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

describe('reading EXIF', () => {
  it('reads shooting time, camera model and coordinates (including S/W signs)', async () => {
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

  it('returns null lat/lon for photos without GPS', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'plain.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07' })
    const p = await readPhoto(file, dir)
    expect(p.lat).toBeNull()
    expect(p.lon).toBeNull()
    expect(p.takenAt).not.toBeNull()
  })

  it('converts the shooting time to UTC using the file OffsetTimeOriginal', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'utc.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:44:49', offset: '+08:00' })
    const p = await readPhoto(file, dir)
    expect(p.takenAtUtc?.toISOString()).toBe('2026-12-20T08:44:49.000Z')
  })

  it('converts a western offset to UTC in the right direction', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'west.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:44:49', offset: '-05:00' })
    const p = await readPhoto(file, dir)
    expect(p.takenAtUtc?.toISOString()).toBe('2026-12-20T21:44:49.000Z')
  })

  it('leaves takenAtUtc null when the file has no timezone offset (ignores inferred zones)', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'nozone.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07' })
    const p = await readPhoto(file, dir)
    expect(p.takenAt).not.toBeNull()
    expect(p.takenAtUtc).toBeNull()
  })

  it('falls back to XMP GPS when EXIF GPS is missing (positive coordinates)', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'xmp-only.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07' })
    await exiftool.write(
      file,
      { 'XMP-exif:GPSLatitude': 34.744763, 'XMP-exif:GPSLongitude': 112.396166 },
      ['-overwrite_original']
    )
    const p = await readPhoto(file, dir)
    expect(p.error).toBeUndefined()
    expect(p.lat).toBeCloseTo(34.744763, 4)
    expect(p.lon).toBeCloseTo(112.396166, 4)
    expect(hasGps(p)).toBe(true)
  })

  it('reads negative XMP GPS (southern/western hemispheres) with the right sign', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'xmp-sw.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07' })
    await exiftool.write(
      file,
      { 'XMP-exif:GPSLatitude': -33.8688, 'XMP-exif:GPSLongitude': -70.6693 },
      ['-overwrite_original']
    )
    const p = await readPhoto(file, dir)
    expect(p.lat).toBeCloseTo(-33.8688, 4)
    expect(p.lon).toBeCloseTo(-70.6693, 4)
  })

  it('prefers EXIF GPS over XMP GPS when both are present', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'both-gps.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07', lat: 1, lon: 2 })
    await exiftool.write(
      file,
      { 'XMP-exif:GPSLatitude': 30, 'XMP-exif:GPSLongitude': 110 },
      ['-overwrite_original']
    )
    const p = await readPhoto(file, dir)
    expect(p.lat).toBeCloseTo(1, 4)
    expect(p.lon).toBeCloseTo(2, 4)
  })
})

describe('writing GPS', () => {
  it('writes positive and negative coordinates and verifies by reading back', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'target.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07' })
    const res = await writeGps(file, -33.8688, 151.2093)
    expect(res.ok).toBe(true)
    const p = await readPhoto(file, dir)
    expect(p.lat).toBeCloseTo(-33.8688, 4)
    expect(p.lon).toBeCloseTo(151.2093, 4)
  })

  it('writes the GPS standard time and status tags (same block as camera-native files)', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'gps-time.jpg')
    await makeJpeg(file, { date: '2026:12:26 13:40:13', offset: '+08:00' })
    const res = await writeGps(file, 34.744763, 112.396166, {
      utcTime: new Date('2026-12-26T05:40:13.793Z')
    })
    expect(res.ok, res.error).toBe(true)
    const tags = await exiftool.read(file)
    // exiftool-vendored parses GPSDateStamp / GPSTimeStamp into ExifDate / ExifTime objects;
    // rawValue checks the actual EXIF format written to the file
    expect(rawValueOf(tags.GPSDateStamp)).toBe('2026:12:26')
    expect(rawValueOf(tags.GPSTimeStamp)).toBe('05:40:13')
    expect(tags.GPSStatus).toBe('Measurement Active')
    expect(tags.GPSMeasureMode).toBe('2-Dimensional Measurement')
    expect(tags.GPSDifferential).toBe('No Correction')
    expect(tags.GPSDateTime?.toDate()?.toISOString()).toBe('2026-12-26T05:40:13.000Z')
  })

  it('does not write GPS time tags when utcTime is omitted', async () => {
    const dir = tempDir()
    const file = path.join(dir, 'no-time.jpg')
    await makeJpeg(file, { date: '2026:12:20 16:05:07' })
    const res = await writeGps(file, 34.5, 112.4)
    expect(res.ok, res.error).toBe(true)
    const tags = await exiftool.read(file)
    expect(tags.GPSDateTime ?? null).toBeNull()
    expect(tags.GPSTimeStamp ?? null).toBeNull()
  })

  it('in-place mode: skips existing GPS by default, overwrite replaces it, backup creates .orig', async () => {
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
    // The backup must not have GPS
    const backup = await readPhoto(targetFile + '.orig', dir)
    expect(backup.lat).toBeNull()
    // Photos that already had GPS are untouched
    const untouched = await readPhoto(hasFile, dir)
    expect(untouched.lat).toBeCloseTo(1, 4)
  })

  it('copy mode: keeps the relative directory structure, leaves originals unchanged, copies existing-GPS files as-is', async () => {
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

    // Originals unchanged
    expect(fs.readFileSync(targetFile).equals(targetBefore)).toBe(true)
    // Directory structure preserved
    expect(fs.existsSync(path.join(outDir, 'donor.JPG'))).toBe(true)
    expect(fs.existsSync(path.join(outDir, 'raw', 'target.JPG'))).toBe(true)
    expect(fs.existsSync(path.join(outDir, 'jpeg', 'has.JPG'))).toBe(true)
    // The copy has GPS
    const fixed = await readPhoto(path.join(outDir, 'raw', 'target.JPG'), outDir)
    expect(fixed.lat).toBeCloseTo(34.57655, 4)
    expect(fixed.lon).toBeCloseTo(112.45132, 4)
  })

  it('copy mode fails without overwriting when the output file already exists', async () => {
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

  it('nearest mode end to end: matches different donors by time', async () => {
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

  it('takes the written GPS time from the target shooting time, not the donor shooting time', async () => {
    const dir = tempDir()
    await makeJpeg(path.join(dir, 'donor.JPG'), {
      date: '2026:12:20 16:44:49',
      offset: '+08:00',
      lat: 34.744763,
      lon: 112.396166
    })
    await makeJpeg(path.join(dir, 'target.JPG'), {
      date: '2026:12:26 13:40:13',
      offset: '+08:00'
    })
    const { files } = await collectInputs([path.join(dir, 'target.JPG')])
    const targets = await readPhotos(files)
    const { files: donorFiles } = await collectInputs([path.join(dir, 'donor.JPG')])
    const donor = (await readPhotos(donorFiles))[0]
    const summary = await applyFixes(planFixes(targets, { singleDonor: donor }), {
      mode: 'inplace',
      backup: false
    })
    expect(summary.written).toBe(1)
    const tags = await exiftool.read(path.join(dir, 'target.JPG'))
    expect(rawValueOf(tags.GPSDateStamp)).toBe('2026:12:26')
    expect(rawValueOf(tags.GPSTimeStamp)).toBe('05:40:13')
    expect(tags.GPSDateTime?.toDate()?.toISOString()).toBe('2026-12-26T05:40:13.000Z')
    // Original fields such as shooting time stay unchanged
    const fixed = await readPhoto(path.join(dir, 'target.JPG'), dir)
    expect(fixed.takenAt?.getHours()).toBe(13)
    expect(fixed.takenAt?.getMinutes()).toBe(40)
  })
})

// Optional: run a write verification against a real sample photo
//   GPSCOPY_TEST_ARW=/path/to/A7M5.ARW pnpm test
const realSample = process.env.GPSCOPY_TEST_ARW
describe.skipIf(!realSample)('real sample (GPSCOPY_TEST_ARW)', () => {
  it('copies a real sample, writes GPS, and reads it back', async () => {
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
