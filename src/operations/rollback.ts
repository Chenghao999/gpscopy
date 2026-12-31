import * as fs from 'node:fs'
import { readPhoto, removeGps, writeGps } from '../exif/index.js'
import { Journal, JournalEntry } from './journal.js'

export type RollbackPlan =
  | 'restore-backup'
  | 'restore-previous'
  | 'remove'
  | 'skip-changed'
  | 'skip-missing'
  | 'failed'

export interface RollbackItem {
  entry: JournalEntry
  plan: RollbackPlan
  error?: string
}

export interface RollbackOptions {
  journal: Journal
  /** Run id to roll back; defaults to the run of the most recent journal record */
  runId?: string | null
  /** Only print/report what would be done; do not modify any files */
  dryRun?: boolean
  onItem?: (item: RollbackItem) => void
}

export interface RollbackSummary {
  runId: string | null
  total: number
  restoredBackup: number
  restoredPrevious: number
  removed: number
  skipped: number
  failed: number
  failures: { path: string; error: string }[]
  /** True when there were no journal records / no records for the run */
  empty: boolean
}

function writtenCoords(entry: JournalEntry): { lat: number; lon: number } | null {
  const lat = Number(entry.written.GPSLatitude)
  const lon = Number(entry.written.GPSLongitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  return { lat, lon }
}

function restoreFromBackup(backupPath: string, targetPath: string): void {
  const st = fs.statSync(backupPath)
  fs.copyFileSync(backupPath, targetPath)
  fs.utimesSync(targetPath, st.atime, st.mtime)
}

/**
 * Undo one apply run recorded in the journal (records are processed newest first):
 * - if a backup file was recorded and still exists, restore the target from it byte-for-byte;
 * - otherwise, if the target previously had GPS, restore the previous coordinates/time;
 * - otherwise remove the GPS tags that were added.
 * A file is skipped if its current coordinates no longer match what was logged (changed since).
 */
export async function rollbackRun(opts: RollbackOptions): Promise<RollbackSummary> {
  const summary: RollbackSummary = {
    runId: null,
    total: 0,
    restoredBackup: 0,
    restoredPrevious: 0,
    removed: 0,
    skipped: 0,
    failed: 0,
    failures: [],
    empty: true
  }

  const entries = opts.journal.read()
  if (entries.length === 0) return summary

  const runId = opts.runId ?? entries[entries.length - 1].runId
  summary.runId = runId
  const selected = entries.filter((e) => e.runId === runId)
  if (selected.length === 0) return summary
  summary.empty = false
  summary.total = selected.length

  const report = (item: RollbackItem): void => {
    if (item.plan === 'restore-backup') summary.restoredBackup++
    else if (item.plan === 'restore-previous') summary.restoredPrevious++
    else if (item.plan === 'remove') summary.removed++
    else if (item.plan === 'skip-changed' || item.plan === 'skip-missing') summary.skipped++
    else {
      summary.failed++
      summary.failures.push({ path: item.entry.targetPath, error: item.error ?? '' })
    }
    opts.onItem?.(item)
  }

  // Undo in reverse order of the writes
  for (const entry of [...selected].reverse()) {
    const targetPath = entry.targetPath
    if (!fs.existsSync(targetPath)) {
      report({ entry, plan: 'skip-missing' })
      continue
    }

    const current = await readPhoto(targetPath, '')
    if (current.error) {
      report({ entry, plan: 'failed', error: current.error })
      continue
    }
    const coords = writtenCoords(entry)
    if (
      coords === null ||
      current.lat === null ||
      current.lon === null ||
      Math.abs(current.lat - coords.lat) > 1e-5 ||
      Math.abs(current.lon - coords.lon) > 1e-5
    ) {
      // Coordinates no longer match the logged write: do not touch the file
      report({ entry, plan: 'skip-changed' })
      continue
    }

    const backupPath = entry.backupPath
    if (backupPath && fs.existsSync(backupPath)) {
      if (!opts.dryRun) {
        try {
          restoreFromBackup(backupPath, targetPath)
        } catch (e) {
          report({ entry, plan: 'failed', error: e instanceof Error ? e.message : String(e) })
          continue
        }
      }
      report({ entry, plan: 'restore-backup' })
      continue
    }

    const prev = entry.target.previous
    if (prev.hadGps && prev.lat !== null && prev.lon !== null) {
      if (!opts.dryRun) {
        const prevTime = prev.gpsTime ? new Date(prev.gpsTime) : null
        const res = await writeGps(targetPath, prev.lat, prev.lon, {
          utcTime: prevTime && Number.isFinite(prevTime.getTime()) ? prevTime : null
        })
        if (!res.ok) {
          report({ entry, plan: 'failed', error: res.error ?? 'write failed' })
          continue
        }
      }
      report({ entry, plan: 'restore-previous' })
      continue
    }

    if (!opts.dryRun) {
      const res = await removeGps(targetPath)
      if (!res.ok) {
        report({ entry, plan: 'failed', error: res.error ?? 'remove failed' })
        continue
      }
    }
    report({ entry, plan: 'remove' })
  }

  return summary
}
