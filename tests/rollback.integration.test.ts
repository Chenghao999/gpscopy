import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { exiftool } from 'exiftool-vendored'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { applyFixes } from '../src/operations/apply.js'
import { readPhoto, readPhotos, shutdownExifTool, writeGps } from '../src/exif/index.js'
import { Journal } from '../src/operations/journal.js'
import { planFixes } from '../src/operations/match.js'
import { collectInputs } from '../src/core/resolve.js'

const TINY_JPEG_B64 =
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYzLjI0LjEwMAD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABKAAEAAAAAAAAAAAAAAAAAAAAAAQEAAAAAAAAAAAAAAAAAAAAAEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgABAAEAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8AAA//2Q=='

const temps: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpscopy-rollback-'))
  temps.push(dir)
  return dir
}

async function makeJpeg(
  filePath: string,
  meta: { date?: string; offset?: string; lat?: number; lon?: number }
): Promise<void> {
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
  await exiftool.write(filePath, tags, ['-overwrite_original'])
}

async function planAndApply(
  targets: string[],
  donorFile: string,
  opts: { journal: Journal; runId: string; backup?: boolean; overwrite?: boolean; outputDir?: string }
): Promise<void> {
  const { files } = await collectInputs(targets)
  const targetInfos = await readPhotos(files)
  const { files: donorFiles } = await collectInputs([donorFile])
  const donor = (await readPhotos(donorFiles))[0]
  const fixes = planFixes(targetInfos, { singleDonor: donor, overwrite: opts.overwrite })
  const summary = await applyFixes(fixes, {
    mode: opts.outputDir ? 'copy' : 'inplace',
    outputDir: opts.outputDir,
    backup: opts.backup === true,
    journal: opts.journal,
    runId: opts.runId
  })
  expect(summary.failed, JSON.stringify(summary.failures)).toBe(0)
}

afterEach(() => {
  for (const t of temps.splice(0)) fs.rmSync(t, { recursive: true, force: true })
})

afterAll(async () => {
  await shutdownExifTool()
})

describe('operation journal + rollback', () => {
  it('records donor, target, previous state and written tags; rollback removes newly added GPS', async () => {
    const dir = tempDir()
    const donorFile = path.join(dir, 'donor.JPG')
    const targetFile = path.join(dir, 'target.JPG')
    await makeJpeg(donorFile, { date: '2026-12-26 14:02:03', offset: '+08:00', lat: 34.744763, lon: 112.396166 })
    await makeJpeg(targetFile, { date: '2026-12-26 13:40:13', offset: '+08:00' })
    const journal = new Journal({ path: path.join(dir, 'journal.jsonl') })

    await planAndApply([targetFile], donorFile, { journal, runId: 'run-1' })

    const entries = journal.read()
    expect(entries).toHaveLength(1)
    const e = entries[0]
    expect(e.runId).toBe('run-1')
    expect(e.mode).toBe('inplace')
    expect(e.donor.path).toBe(donorFile)
    expect(e.donor.lat).toBeCloseTo(34.744763, 5)
    expect(e.donor.lon).toBeCloseTo(112.396166, 5)
    expect(e.donor.takenAt).toContain('2026:12:26 14:02:03')
    expect(e.targetPath).toBe(targetFile)
    expect(e.sourcePath).toBeNull()
    expect(e.backupPath).toBeNull()
    expect(e.target.previous).toEqual({ hadGps: false, lat: null, lon: null, gpsTime: null })
    expect(e.written.GPSLatitude).toBeCloseTo(34.744763, 6)
    expect(e.written.GPSLongitude).toBeCloseTo(112.396166, 6)
    expect(e.written.GPSLatitudeRef).toBe('N')
    expect(e.written.GPSLongitudeRef).toBe('E')
    expect(e.written.GPSVersionID).toBe('2.3.0.0')
    expect(e.written.GPSMapDatum).toBe('WGS-84')
    expect(e.written.GPSTimeStamp).toBe('05:40:13')
    expect(e.written.GPSDateStamp).toBe('2026:12:26')
    expect((await readPhoto(targetFile, dir)).lat).toBeCloseTo(34.744763, 4)

    // dry-run does not modify the file
    const { rollbackRun } = await import('../src/operations/rollback.js')
    const dry = await rollbackRun({ journal, dryRun: true })
    expect(dry.removed).toBe(1)
    expect((await readPhoto(targetFile, dir)).lat).not.toBeNull()

    const res = await rollbackRun({ journal })
    expect(res.runId).toBe('run-1')
    expect(res.removed).toBe(1)
    expect(res.failed).toBe(0)
    const after = await readPhoto(targetFile, dir)
    expect(after.lat).toBeNull()
    expect(after.lon).toBeNull()
    // shooting time is untouched
    expect(after.takenAtRaw).toContain('2026:12:26 13:40:13')
    expect(after.takenAtUtc?.toISOString()).toBe('2026-12-26T05:40:13.000Z')
  })

  it('restores the original file from the .orig backup byte-for-byte', async () => {
    const dir = tempDir()
    const donorFile = path.join(dir, 'donor.JPG')
    const targetFile = path.join(dir, 'target.JPG')
    await makeJpeg(donorFile, { date: '2026-12-26 14:02:03', offset: '+08:00', lat: 34.744763, lon: 112.396166 })
    await makeJpeg(targetFile, { date: '2026-12-26 13:40:13', offset: '+08:00' })
    const originalBytes = fs.readFileSync(targetFile)
    const journal = new Journal({ path: path.join(dir, 'journal.jsonl') })

    await planAndApply([targetFile], donorFile, { journal, runId: 'run-backup', backup: true })
    const e = journal.read()[0]
    expect(e.backupPath).toBe(targetFile + '.orig')
    expect(fs.existsSync(e.backupPath!)).toBe(true)

    const { rollbackRun } = await import('../src/operations/rollback.js')
    const res = await rollbackRun({ journal })
    expect(res.restoredBackup).toBe(1)
    expect(res.failed).toBe(0)
    expect(fs.readFileSync(targetFile).equals(originalBytes)).toBe(true)
  })

  it('restores the previous GPS coordinates/time when an existing GPS was overwritten', async () => {
    const dir = tempDir()
    const donorFile = path.join(dir, 'donor.JPG')
    const targetFile = path.join(dir, 'target.JPG')
    await makeJpeg(donorFile, { date: '2026-12-26 14:02:03', offset: '+08:00', lat: 34.744763, lon: 112.396166 })
    await makeJpeg(targetFile, { date: '2026-12-20 16:05:07', offset: '+08:00' })
    // Give the target an existing GPS block with a known time
    const prevTime = new Date('2026-12-20T08:00:00Z')
    await writeGps(targetFile, 1.5, 2.5, { utcTime: prevTime })
    const journal = new Journal({ path: path.join(dir, 'journal.jsonl') })

    await planAndApply([targetFile], donorFile, { journal, runId: 'run-overwrite', overwrite: true })
    const e = journal.read()[0]
    expect(e.target.previous.hadGps).toBe(true)
    expect(e.target.previous.lat).toBeCloseTo(1.5, 5)
    expect(e.target.previous.lon).toBeCloseTo(2.5, 5)
    expect(e.target.previous.gpsTime).toBe('2026-12-20T08:00:00.000Z')
    expect((await readPhoto(targetFile, dir)).lat).toBeCloseTo(34.744763, 4)

    const { rollbackRun } = await import('../src/operations/rollback.js')
    const res = await rollbackRun({ journal })
    expect(res.restoredPrevious).toBe(1)
    expect(res.failed).toBe(0)
    const after = await readPhoto(targetFile, dir)
    expect(after.lat).toBeCloseTo(1.5, 4)
    expect(after.lon).toBeCloseTo(2.5, 4)
    expect(after.gpsTimeUtc?.toISOString()).toBe('2026-12-20T08:00:00.000Z')
  })

  it('skips files whose coordinates changed after the logged write', async () => {
    const dir = tempDir()
    const donorFile = path.join(dir, 'donor.JPG')
    const targetFile = path.join(dir, 'target.JPG')
    await makeJpeg(donorFile, { date: '2026-12-26 14:02:03', offset: '+08:00', lat: 34.744763, lon: 112.396166 })
    await makeJpeg(targetFile, { date: '2026-12-26 13:40:13', offset: '+08:00' })
    const journal = new Journal({ path: path.join(dir, 'journal.jsonl') })
    await planAndApply([targetFile], donorFile, { journal, runId: 'run-changed' })

    // Someone edits the GPS afterwards
    await writeGps(targetFile, 30, 110)

    const { rollbackRun } = await import('../src/operations/rollback.js')
    const res = await rollbackRun({ journal })
    expect(res.skipped).toBe(1)
    expect(res.removed).toBe(0)
    expect((await readPhoto(targetFile, dir)).lat).toBeCloseTo(30, 4)
  })

  it('records copy-mode writes with the output path as target and the source path preserved', async () => {
    const dir = tempDir()
    const inDir = path.join(dir, 'in')
    const outDir = path.join(dir, 'out')
    const donorFile = path.join(inDir, 'donor.JPG')
    const targetFile = path.join(inDir, 'raw', 'target.JPG')
    await makeJpeg(donorFile, { date: '2026-12-26 14:02:03', offset: '+08:00', lat: 34.744763, lon: 112.396166 })
    await makeJpeg(targetFile, { date: '2026-12-26 13:40:13', offset: '+08:00' })
    const journal = new Journal({ path: path.join(dir, 'journal.jsonl') })

    await planAndApply([inDir], donorFile, { journal, runId: 'run-copy', outputDir: outDir })
    const e = journal.read()[0]
    const dest = path.join(outDir, 'raw', 'target.JPG')
    expect(e.mode).toBe('copy')
    expect(e.targetPath).toBe(dest)
    expect(e.sourcePath).toBe(targetFile)
    expect(e.backupPath).toBeNull()
    expect((await readPhoto(dest, outDir)).lat).toBeCloseTo(34.744763, 4)

    const { rollbackRun } = await import('../src/operations/rollback.js')
    const res = await rollbackRun({ journal })
    expect(res.removed).toBe(1)
    expect((await readPhoto(dest, outDir)).lat).toBeNull()
  })

  it('handles photo names with spaces, CJK, brackets, ampersands and a narrow no-break space', async () => {
    const dir = tempDir()
    const donorFile = path.join(dir, '供体 (原图) [A] & 母本.JPG')
    const targetFile = path.join(dir, '目标 [2026] (1) & 照片\u202F副本.JPG')
    await makeJpeg(donorFile, { date: '2026-12-26 14:02:03', offset: '+08:00', lat: 34.744763, lon: 112.396166 })
    await makeJpeg(targetFile, { date: '2026-12-26 13:40:13', offset: '+08:00' })
    const journal = new Journal({ path: path.join(dir, 'journal.jsonl') })

    const dirPosix = dir.split(path.sep).join('/')
    await planAndApply([`${dirPosix}/*.JPG`], donorFile, { journal, runId: 'run-special' })
    const entries = journal.read()
    expect(entries).toHaveLength(1)
    expect(entries[0].targetPath).toBe(targetFile)
    expect((await readPhoto(targetFile, dir)).lat).toBeCloseTo(34.744763, 4)

    const { rollbackRun } = await import('../src/operations/rollback.js')
    const res = await rollbackRun({ journal })
    expect(res.removed).toBe(1)
    expect((await readPhoto(targetFile, dir)).lat).toBeNull()
  })

  it('rolls back only the most recent run by default, or a specific run with --run', async () => {
    const dir = tempDir()
    const donorFile = path.join(dir, 'donor.JPG')
    const t1 = path.join(dir, 't1.JPG')
    const t2 = path.join(dir, 't2.JPG')
    await makeJpeg(donorFile, { date: '2026-12-26 14:02:03', offset: '+08:00', lat: 34.744763, lon: 112.396166 })
    await makeJpeg(t1, { date: '2026-12-26 13:40:13', offset: '+08:00' })
    await makeJpeg(t2, { date: '2026-12-26 13:40:16', offset: '+08:00' })
    const journal = new Journal({ path: path.join(dir, 'journal.jsonl') })

    await planAndApply([t1], donorFile, { journal, runId: 'run-A' })
    await planAndApply([t2], donorFile, { journal, runId: 'run-B' })
    expect(journal.read()).toHaveLength(2)

    const { rollbackRun } = await import('../src/operations/rollback.js')
    const last = await rollbackRun({ journal })
    expect(last.runId).toBe('run-B')
    expect((await readPhoto(t2, dir)).lat).toBeNull()
    expect((await readPhoto(t1, dir)).lat).not.toBeNull()

    const first = await rollbackRun({ journal, runId: 'run-A' })
    expect(first.runId).toBe('run-A')
    expect(first.removed).toBe(1)
    expect((await readPhoto(t1, dir)).lat).toBeNull()

    const missing = await rollbackRun({ journal, runId: 'run-nope' })
    expect(missing.empty).toBe(true)
  })
})
