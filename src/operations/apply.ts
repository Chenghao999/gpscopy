import * as fs from 'node:fs'
import * as path from 'node:path'
import { writeGps } from '../exif/index.js'
import { t } from '../i18n/index.js'
import { Journal, JournalDonor, JournalEntry, JournalPrevious, newRunId } from './journal.js'
import { PlannedFix } from './match.js'
import { relativeToBase } from '../core/resolve.js'
import { hasGps, PhotoInfo } from '../core/types.js'
import { formatCoords } from '../core/format.js'

export interface ApplyOptions {
  mode: 'inplace' | 'copy'
  outputDir?: string
  /** Back up each file to <filename>.orig before writing in place */
  backup: boolean
  /** Operation journal; when provided, every written photo is recorded for rollback */
  journal?: Journal | null
  /** Run id shared by all records of this apply run (generated when omitted) */
  runId?: string
  onResult?: (r: ResultLine) => void
}

export interface ResultLine {
  fix: PlannedFix
  status: 'written' | 'copied' | 'skipped' | 'failed'
  message: string
}

export interface ApplySummary {
  written: number
  copied: number
  skipped: number
  failed: number
  failures: { path: string; error: string }[]
  /** Error from writing the journal, if any (photo writes still count as done) */
  journalError?: string
  /** Run id used for journal records */
  runId?: string
}

function isExists(p: string): boolean {
  try {
    fs.accessSync(p)
    return true
  } catch {
    return false
  }
}

function copyPreserveTimes(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
  const st = fs.statSync(src)
  fs.utimesSync(dest, st.atime, st.mtime)
}

function donorInfo(d: PhotoInfo): JournalDonor {
  return { path: d.path, lat: d.lat!, lon: d.lon!, takenAt: d.takenAtRaw }
}

function previousState(p: PhotoInfo): JournalPrevious {
  return {
    hadGps: hasGps(p),
    lat: p.lat,
    lon: p.lon,
    gpsTime: p.gpsTimeUtc ? p.gpsTimeUtc.toISOString() : null
  }
}

export async function applyFixes(fixes: PlannedFix[], opts: ApplyOptions): Promise<ApplySummary> {
  const summary: ApplySummary = { written: 0, copied: 0, skipped: 0, failed: 0, failures: [] }
  const runId = opts.journal ? (opts.runId ?? newRunId()) : undefined
  if (runId) summary.runId = runId

  const emit = (r: ResultLine): void => {
    opts.onResult?.(r)
    if (r.status === 'written') summary.written++
    else if (r.status === 'copied') summary.copied++
    else if (r.status === 'skipped') summary.skipped++
    else {
      summary.failed++
      summary.failures.push({ path: r.fix.target.path, error: r.message })
    }
  }

  const record = (
    fix: PlannedFix,
    writtenPath: string,
    sourcePath: string | null,
    backupPath: string | null,
    written: Record<string, string | number>
  ): void => {
    if (!opts.journal || !runId) return
    const entry: JournalEntry = {
      time: new Date().toISOString(),
      runId,
      mode: opts.mode,
      targetPath: writtenPath,
      sourcePath,
      backupPath,
      donor: donorInfo(fix.donor!),
      target: { takenAt: fix.target.takenAtRaw, previous: previousState(fix.target) },
      written
    }
    try {
      opts.journal.append([entry])
    } catch (e) {
      summary.journalError ??= e instanceof Error ? e.message : String(e)
    }
  }

  for (const fix of fixes) {
    const target = fix.target
    const wantsWrite = fix.action === 'write' && fix.donor !== null

    if (opts.mode === 'inplace') {
      if (!wantsWrite) {
        emit({ fix, status: 'skipped', message: fix.note ?? t('common.skipped') })
        continue
      }
      const donor = fix.donor!
      let backupPath: string | null = null
      if (opts.backup) {
        backupPath = target.path + '.orig'
        if (isExists(backupPath)) {
          emit({ fix, status: 'failed', message: t('apply.errBackupExists', { path: backupPath }) })
          continue
        }
      }
      try {
        if (backupPath) fs.copyFileSync(target.path, backupPath)
      } catch (e) {
        emit({
          fix,
          status: 'failed',
          message: t('apply.errBackupFailed', { error: e instanceof Error ? e.message : String(e) })
        })
        continue
      }
      const res = await writeGps(target.path, donor.lat!, donor.lon!, {
        utcTime: target.takenAtUtc
      })
      if (!res.ok) {
        emit({ fix, status: 'failed', message: res.error ?? t('apply.errWriteFailed') })
        continue
      }
      record(fix, target.path, null, backupPath, res.written ?? {})
      const coords = formatCoords(donor.lat!, donor.lon!)
      emit({
        fix,
        status: 'written',
        message:
          fix.timeDiffMs !== null
            ? t('apply.msgWritten', { coords })
            : t('apply.msgWrittenNoTime', { coords })
      })
      continue
    }

    // Copy mode: every target is copied to the output directory; files that need fixing
    // get GPS written on the copy, files that already have GPS are copied as-is.
    if (!opts.outputDir) {
      emit({ fix, status: 'failed', message: t('apply.errCopyModeNoOutput') })
      continue
    }
    const dest = path.join(opts.outputDir, relativeToBase(target))
    if (isExists(dest)) {
      emit({ fix, status: 'failed', message: t('apply.errOutputExists', { path: dest }) })
      continue
    }
    try {
      copyPreserveTimes(target.path, dest)
    } catch (e) {
      emit({
        fix,
        status: 'failed',
        message: t('apply.errCopyFailed', { error: e instanceof Error ? e.message : String(e) })
      })
      continue
    }
    if (!wantsWrite) {
      const has = hasGps(target)
      emit({
        fix,
        status: 'copied',
        message: has
          ? t('apply.msgCopiedHasGps')
          : t('apply.msgCopiedNote', { note: fix.note ?? t('common.skipped') })
      })
      continue
    }
    const donor = fix.donor!
    const res = await writeGps(dest, donor.lat!, donor.lon!, {
      utcTime: target.takenAtUtc
    })
    if (!res.ok) {
      const error = res.error ?? t('apply.errWriteFailed')
      emit({
        fix,
        status: 'failed',
        message: t('apply.errWriteCopyFailed', { error, dest })
      })
      continue
    }
    record(fix, dest, target.path, null, res.written ?? {})
    emit({
      fix,
      status: 'written',
      message: t('apply.msgWrittenCopy', {
        coords: formatCoords(donor.lat!, donor.lon!),
        dest
      })
    })
  }

  return summary
}
