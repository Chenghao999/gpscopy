import type { Command } from 'commander'
import * as path from 'node:path'
import { collectInputs, InputFile, relativeToBase } from '../core/resolve.js'
import { readPhotos } from '../exif/index.js'
import { formatCoords, formatDiff, formatTime, parseDurationMs } from '../core/format.js'
import { PlanAction, planFixes, PlannedFix } from '../operations/match.js'
import { applyFixes } from '../operations/apply.js'
import { Journal, newRunId, resolveLogPath } from '../operations/journal.js'
import { hasGps, PhotoInfo } from '../core/types.js'
import { t } from '../i18n/index.js'
import {
  LANG_OPTION_DESCRIPTION,
  LOG_OPTION_DESCRIPTION,
  displayPath,
  printWarnings
} from './shared.js'

/** Rough column alignment: CJK characters count as 2 columns. */
function pad(s: string, width: number): string {
  let w = 0
  for (const ch of s) w += ch.charCodeAt(0) > 0x2e7f ? 2 : 1
  return s + ' '.repeat(Math.max(0, width - w))
}

function actionText(fix: PlannedFix, copyMode: boolean): string {
  if (copyMode) {
    return fix.action === 'write' ? t('apply.action.writeCopy') : t('apply.action.copyAsIs')
  }
  switch (fix.action) {
    case 'write':
      return t('apply.action.write')
    case 'skip-has-gps':
      return t('apply.action.skipHasGps')
    case 'skip-too-far':
      return t('apply.action.skipTooFar')
    case 'skip-no-time':
      return t('apply.action.skipNoTime')
  }
}

export function registerApply(program: Command): void {
  program
    .command('apply')
    .description(t('apply.commandDescription'))
    .argument('[targets...]', 'target photos: files, directories or glob patterns')
    .option('--from <path>', 'donor: a photo, directory or glob pattern')
    .option('--nearest', 'match donors by shooting time (without --from, uses photos with GPS among the targets)')
    .option('--max-diff <duration>', 'maximum time difference in nearest mode, e.g. 30m, 2h, 1d; 0 means no limit', '30m')
    .option('--output <dir>', 'copy mode: leave original files untouched and write results to this directory, preserving the relative structure')
    .option('--backup', 'in in-place mode, back up each original as <filename>.orig before writing')
    .option('--overwrite', 'also overwrite photos that already have GPS')
    .option('--dry-run', 'only print the plan; do not modify any files')
    .option('--no-recursive', 'do not recurse into subdirectories')
    .option('--log <file>', LOG_OPTION_DESCRIPTION)
    .option('--lang <locale>', LANG_OPTION_DESCRIPTION)
    .action(async (targets: string[], opts: {
      from?: string
      nearest?: boolean
      maxDiff: string
      output?: string
      backup?: boolean
      overwrite?: boolean
      dryRun?: boolean
      recursive: boolean
      log?: string
    }) => {
      const nearest = opts.nearest === true
      const overwrite = opts.overwrite === true
      const dryRun = opts.dryRun === true
      const copyMode = typeof opts.output === 'string'
      const outputDir = copyMode ? path.resolve(opts.output!) : undefined

      const maxDiffMs = parseDurationMs(opts.maxDiff)
      if (maxDiffMs === null) {
        throw new Error(t('apply.errBadMaxDiff', { value: opts.maxDiff }))
      }

      if (targets.length === 0 && !opts.from) {
        throw new Error(t('apply.errNeedTarget'))
      }
      if (targets.length === 0 && !nearest) {
        throw new Error(t('apply.errFromWithoutTarget'))
      }

      // Targets
      const targetPatterns = targets.length > 0 ? targets : [opts.from!]
      const targetInputs = await collectInputs(targetPatterns, { recursive: opts.recursive })
      printWarnings(targetInputs.warnings)
      if (targetInputs.files.length === 0) {
        throw new Error(t('apply.errNoTargets'))
      }

      // Donors
      let donorInputs: InputFile[] | null = null
      const fromPath = opts.from
      if (fromPath) {
        const fromResult = await collectInputs([fromPath], { recursive: opts.recursive })
        printWarnings(fromResult.warnings)
        donorInputs = fromResult.files
        if (donorInputs.length === 0) throw new Error(t('apply.errNoDonorFrom', { path: fromPath }))
      }

      const targetsInfo: PhotoInfo[] = await readPhotos(targetInputs.files)
      const donorInfos: PhotoInfo[] = donorInputs ? await readPhotos(donorInputs) : []

      // Warn about unreadable targets (they will be skipped by the planner)
      const triedToRead = targetsInfo.filter((p) => p.error)
      for (const p of triedToRead) {
        console.error(t('apply.warnReadFailed', { path: displayPath(p.path), error: p.error ?? '' }))
      }

      let donorsForPlan: PhotoInfo[]
      if (nearest) {
        if (donorInputs) {
          donorsForPlan = donorInfos.filter(hasGps)
        } else {
          donorsForPlan = targetsInfo.filter(hasGps)
        }
        if (donorsForPlan.length === 0) {
          throw new Error(
            donorInputs ? t('apply.errNoDonorWithGpsNearest') : t('apply.errNoDonorWithGpsAuto')
          )
        }
      } else {
        if (!donorInputs) throw new Error(t('apply.errNeedFromOrNearest'))
        donorsForPlan = donorInfos.filter(hasGps)
        if (donorsForPlan.length === 0) throw new Error(t('apply.errDonorNoGps'))
        if (donorsForPlan.length > 1) {
          throw new Error(t('apply.errMultipleDonors', { count: donorsForPlan.length }))
        }
      }

      const fixes = planFixes(targetsInfo, nearest
        ? { nearestDonors: donorsForPlan, maxDiffMs: maxDiffMs > 0 ? maxDiffMs : null, overwrite }
        : { singleDonor: donorsForPlan[0], overwrite })

      // Print the plan
      if (!nearest) {
        const d = donorsForPlan[0]
        console.log(
          t('apply.donorLabel', {
            path: displayPath(d.path),
            coords: formatCoords(d.lat!, d.lon!),
            time: formatTime(d.takenAt),
            model: d.model ?? t('common.none')
          })
        )
      } else {
        const count = donorsForPlan.length
        console.log(
          maxDiffMs > 0
            ? t('apply.nearestWithLimit', { count, limit: formatDiff(maxDiffMs) })
            : t('apply.nearestNoLimit', { count })
        )
      }

      const rows = fixes.filter((f) => f.action !== 'skip-has-gps' || copyMode)
      const writeCount = fixes.filter((f) => f.action === 'write').length
      if (rows.length > 0) {
        const header = [
          t('apply.table.action'),
          t('apply.table.target'),
          t('apply.table.time'),
          t('apply.table.donor'),
          t('apply.table.diff')
        ]
        const tableRows = rows.map((f) => [
          actionText(f, copyMode),
          relativeToBase(f.target),
          formatTime(f.target.takenAt),
          f.donor ? `${path.basename(f.donor.path)} (${formatCoords(f.donor.lat!, f.donor.lon!)})` : t('common.none'),
          formatDiff(f.timeDiffMs)
        ])
        const widths = header.map((h, i) => Math.max(...[h, ...tableRows.map((r) => r[i])].map((s) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 2 : 1), 0))))
        const line = (cols: string[]): string => cols.map((c, i) => pad(c, widths[i])).join('  ').trimEnd()
        console.log(line(header))
        for (const r of tableRows) console.log(line(r))
      } else {
        console.log(t('apply.nothingToDo'))
      }

      const skippedDetail = (action: PlanAction): number => fixes.filter((f) => f.action === action).length
      if (writeCount === 0 && !copyMode) {
        console.log(
          t('apply.summarySkipped', {
            write: 0,
            skip: fixes.length,
            hasGps: skippedDetail('skip-has-gps'),
            tooFar: skippedDetail('skip-too-far'),
            noTime: skippedDetail('skip-no-time')
          })
        )
        return
      }

      if (dryRun) {
        console.log(t('apply.dryRun', { count: writeCount }))
        return
      }

      console.log('')
      const logPath = resolveLogPath(opts.log)
      const journal = logPath ? new Journal({ path: logPath }) : null
      const summary = await applyFixes(fixes, {
        mode: copyMode ? 'copy' : 'inplace',
        outputDir,
        backup: opts.backup === true,
        journal,
        runId: journal ? newRunId() : undefined,
        onResult: (r) => {
          const name = relativeToBase(r.fix.target)
          if (r.status === 'written') {
            console.log(t('apply.lineWritten', { name, message: r.message }))
          } else if (r.status === 'copied') {
            console.log(t('apply.lineCopied', { name, message: r.message }))
          } else if (r.status === 'skipped') {
            console.log(t('apply.lineSkipped', { name, message: r.message }))
          } else {
            console.log(t('apply.lineFailed', { name, message: r.message }))
          }
        }
      })

      console.log('')
      const parts = [t('apply.doneWritten', { count: summary.written })]
      if (copyMode) parts.push(t('apply.doneCopied', { count: summary.copied }))
      if (summary.skipped > 0) parts.push(t('apply.doneSkipped', { count: summary.skipped }))
      if (summary.failed > 0) parts.push(t('apply.doneFailed', { count: summary.failed }))
      console.log(t('apply.done', { parts: parts.join(t('apply.partSeparator')) }))
      if (copyMode && outputDir) console.log(t('apply.outputDir', { dir: outputDir }))
      if (journal && summary.written > 0) console.log(t('apply.logSaved', { path: journal.path }))
      if (summary.journalError) console.error(t('apply.warnJournalFailed', { error: summary.journalError }))
      if (summary.failed > 0) process.exitCode = 1
    })
}
