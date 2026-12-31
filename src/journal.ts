import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

/** Maximum number of journal records kept on disk (oldest records are trimmed). */
export const DEFAULT_MAX_ENTRIES = 10_000

/** Default journal location: ~/.gpscopy/journal.jsonl (local only, never committed). */
export const DEFAULT_LOG_FILE = path.join(os.homedir(), '.gpscopy', 'journal.jsonl')

export interface JournalDonor {
  /** Absolute path of the donor photo */
  path: string
  lat: number
  lon: number
  /** Donor shooting time as stored in EXIF (e.g. "2026:12:26 14:02:03.276+08:00") */
  takenAt: string | null
}

export interface JournalPrevious {
  hadGps: boolean
  lat: number | null
  lon: number | null
  /** Previous GPSDateTime as an ISO UTC string, when present */
  gpsTime: string | null
}

export interface JournalEntry {
  /** ISO 8601 timestamp of the write */
  time: string
  /** Groups all records written by one `gpscopy apply` run */
  runId: string
  mode: 'inplace' | 'copy'
  /** Absolute path of the file that was written (copy mode: the output copy) */
  targetPath: string
  /** Original target path in copy mode; null for in-place writes */
  sourcePath: string | null
  /** Backup file created before the write (in-place --backup), else null */
  backupPath: string | null
  donor: JournalDonor
  target: {
    takenAt: string | null
    previous: JournalPrevious
  }
  /** Exact GPS tags and values written to the file */
  written: Record<string, string | number>
}

function expandHome(p: string): string {
  if (p === '~') return os.homedir()
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(os.homedir(), p.slice(2))
  return p
}

/**
 * Resolve the journal file path.
 * Priority: `--log <file>` option > `GPSCOPY_LOG` env > ~/.gpscopy/journal.jsonl.
 * The special values off / none / false / 0 / disable / disabled turn journaling off (returns null).
 */
export function resolveLogPath(
  option?: string | null,
  env: Readonly<Record<string, string | undefined>> = process.env
): string | null {
  const chosen = option && option.trim() !== '' ? option : env.GPSCOPY_LOG
  const raw = chosen?.trim()
  if (raw && ['off', 'none', 'false', '0', 'disable', 'disabled'].includes(raw.toLowerCase())) {
    return null
  }
  if (!raw) return DEFAULT_LOG_FILE
  return path.resolve(expandHome(raw))
}

/** Generate a run id like "20261230-193000-a1b2" (local time + 4 random hex digits). */
export function newRunId(now: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  const stamp =
    `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}` +
    `-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
  const rand = Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0')
  return `${stamp}-${rand}`
}

export interface JournalOptions {
  path: string
  /** Maximum records kept; defaults to DEFAULT_MAX_ENTRIES (10,000) */
  maxEntries?: number
}

function nonEmptyLines(text: string): string[] {
  return text.split(/\r?\n/).filter((l) => l.trim() !== '')
}

/**
 * Append-only JSONL operation journal with automatic trimming to the most recent
 * `maxEntries` records (default 10,000). One line = one written photo.
 */
export class Journal {
  readonly path: string
  readonly maxEntries: number
  private lineCount: number | null = null

  constructor(opts: JournalOptions) {
    this.path = opts.path
    this.maxEntries = Math.max(1, opts.maxEntries ?? DEFAULT_MAX_ENTRIES)
  }

  private existingLines(): string[] {
    try {
      return nonEmptyLines(fs.readFileSync(this.path, 'utf8'))
    } catch {
      return []
    }
  }

  private ensureCount(): number {
    if (this.lineCount === null) this.lineCount = this.existingLines().length
    return this.lineCount
  }

  /** Append entries; if the limit would be exceeded, rewrite keeping only the latest records. */
  append(entries: JournalEntry[]): void {
    if (entries.length === 0) return
    const lines = entries.map((e) => JSON.stringify(e))
    fs.mkdirSync(path.dirname(this.path), { recursive: true })
    const current = this.ensureCount()
    if (current + lines.length <= this.maxEntries) {
      fs.appendFileSync(this.path, lines.join('\n') + '\n', 'utf8')
      this.lineCount = current + lines.length
      return
    }
    const keep = [...this.existingLines(), ...lines].slice(-this.maxEntries)
    const tmp = `${this.path}.${process.pid}.tmp`
    fs.writeFileSync(tmp, keep.join('\n') + '\n', 'utf8')
    fs.renameSync(tmp, this.path)
    this.lineCount = keep.length
  }

  /** Read all entries, oldest first. Malformed lines are skipped. */
  read(): JournalEntry[] {
    const out: JournalEntry[] = []
    for (const line of this.existingLines()) {
      try {
        const e = JSON.parse(line) as JournalEntry
        if (e && typeof e === 'object' && typeof e.runId === 'string' && typeof e.targetPath === 'string') {
          out.push(e)
        }
      } catch {
        // ignore malformed line
      }
    }
    return out
  }
}
