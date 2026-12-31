import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_LOG_FILE,
  DEFAULT_MAX_ENTRIES,
  Journal,
  JournalEntry,
  newRunId,
  resolveLogPath
} from '../src/operations/journal.js'

const temps: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpscopy-journal-'))
  temps.push(dir)
  return dir
}

afterEach(() => {
  for (const t of temps.splice(0)) fs.rmSync(t, { recursive: true, force: true })
})

function entry(i: number, runId = 'run-1'): JournalEntry {
  return {
    time: new Date(2026, 11, 30, 19, 0, i).toISOString(),
    runId,
    mode: 'inplace',
    targetPath: `/photos/target-${i}.ARW`,
    sourcePath: null,
    backupPath: null,
    donor: { path: '/photos/donor.ARW', lat: 34.744763, lon: 112.396166, takenAt: '2026:12:26 14:02:03.276+08:00' },
    target: { takenAt: '2026:12:26 13:40:13.793+08:00', previous: { hadGps: false, lat: null, lon: null, gpsTime: null } },
    written: { GPSLatitude: 34.744763, GPSLongitude: 112.396166, GPSVersionID: '2.3.0.0' }
  }
}

describe('resolveLogPath', () => {
  it('defaults to ~/.gpscopy/journal.jsonl', () => {
    expect(resolveLogPath(undefined, {})).toBe(DEFAULT_LOG_FILE)
    expect(DEFAULT_LOG_FILE.endsWith(path.join('.gpscopy', 'journal.jsonl'))).toBe(true)
  })

  it('honours --log option over the GPSCOPY_LOG env', () => {
    const dir = tempDir()
    expect(resolveLogPath(path.join(dir, 'a.jsonl'), { GPSCOPY_LOG: 'env.jsonl' })).toBe(path.join(dir, 'a.jsonl'))
    expect(resolveLogPath(undefined, { GPSCOPY_LOG: path.join(dir, 'env.jsonl') })).toBe(path.join(dir, 'env.jsonl'))
  })

  it('treats off/none/false/0 as disabled', () => {
    for (const v of ['off', 'none', 'false', '0', 'disable', 'disabled', 'OFF']) {
      expect(resolveLogPath(v, {}), v).toBeNull()
    }
    expect(resolveLogPath(undefined, { GPSCOPY_LOG: 'off' })).toBeNull()
    // --log overrides the env variable
    expect(resolveLogPath('custom.jsonl', { GPSCOPY_LOG: 'off' })).toBe(path.resolve('custom.jsonl'))
  })

  it('expands a leading tilde', () => {
    expect(resolveLogPath('~/logs/x.jsonl', {})).toBe(path.join(os.homedir(), 'logs', 'x.jsonl'))
  })
})

describe('newRunId', () => {
  it('formats local time + 4 hex digits', () => {
    const id = newRunId(new Date(2026, 11, 30, 19, 30, 5))
    expect(id).toMatch(/^20261230-193005-[0-9a-f]{4}$/)
  })
})

describe('Journal', () => {
  it('creates parent directories and appends JSONL records', () => {
    const file = path.join(tempDir(), 'nested', 'dir', 'journal.jsonl')
    const j = new Journal({ path: file })
    j.append([entry(1), entry(2)])
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0]).targetPath).toBe('/photos/target-1.ARW')
    expect(j.read().map((e) => e.targetPath)).toEqual(['/photos/target-1.ARW', '/photos/target-2.ARW'])
  })

  it('keeps only the most recent maxEntries records', () => {
    const file = path.join(tempDir(), 'journal.jsonl')
    const j = new Journal({ path: file, maxEntries: 3 })
    j.append([entry(1), entry(2)])
    j.append([entry(3), entry(4), entry(5)])
    const kept = j.read()
    expect(kept.map((e) => e.targetPath)).toEqual([
      '/photos/target-3.ARW',
      '/photos/target-4.ARW',
      '/photos/target-5.ARW'
    ])
    // A fresh instance sees the trimmed file too
    const reopened = new Journal({ path: file, maxEntries: 3 })
    reopened.append([entry(6)])
    expect(reopened.read().map((e) => e.targetPath)).toEqual([
      '/photos/target-4.ARW',
      '/photos/target-5.ARW',
      '/photos/target-6.ARW'
    ])
  })

  it('defaults to 10,000 max entries', () => {
    const j = new Journal({ path: path.join(tempDir(), 'j.jsonl') })
    expect(j.maxEntries).toBe(DEFAULT_MAX_ENTRIES)
    expect(DEFAULT_MAX_ENTRIES).toBe(10_000)
  })

  it('skips malformed lines when reading', () => {
    const file = path.join(tempDir(), 'journal.jsonl')
    fs.writeFileSync(file, `${JSON.stringify(entry(1))}\nnot json\n{"foo":1}\n${JSON.stringify(entry(2))}\n`)
    const entries = new Journal({ path: file }).read()
    expect(entries.map((e) => e.targetPath)).toEqual(['/photos/target-1.ARW', '/photos/target-2.ARW'])
  })

  it('returns an empty list when the file does not exist', () => {
    expect(new Journal({ path: path.join(tempDir(), 'missing.jsonl') }).read()).toEqual([])
  })
})
