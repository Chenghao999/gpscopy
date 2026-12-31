#!/usr/bin/env node
import { Command } from 'commander'
import * as path from 'node:path'
import { collectInputs, InputFile, relativeToBase } from './resolve.js'
import { readPhotos, shutdownExifTool } from './exif.js'
import { formatCoords, formatDiff, formatTime, parseDurationMs } from './format.js'
import { PlanAction, planFixes, PlannedFix } from './match.js'
import { applyFixes } from './apply.js'
import { hasGps, PhotoInfo } from './types.js'
import { formatKind } from './extensions.js'
import { LOCALES, resolveLocale, setLocale, t } from './i18n/index.js'
import { Journal, newRunId, resolveLogPath } from './journal.js'
import { rollbackRun } from './rollback.js'

const VERSION = '0.1.0'
const LANG_OPTION_DESCRIPTION = 'Output language: en (default), zh-CN'
const LOG_OPTION_DESCRIPTION =
  'operation journal file (default: ~/.gpscopy/journal.jsonl; env GPSCOPY_LOG, "off" disables)'

function displayPath(p: string): string {
  const rel = path.relative(process.cwd(), p)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return p
  return rel
}

function pad(s: string, width: number): string {
  // Rough alignment: CJK characters count as 2 columns
  let w = 0
  for (const ch of s) w += ch.charCodeAt(0) > 0x2e7f ? 2 : 1
  return s + ' '.repeat(Math.max(0, width - w))
}

function printWarnings(warnings: string[]): void {
  for (const w of warnings) console.error(t('common.warning', { message: w }))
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

function createProgram(): Command {
  const program = new Command()

  program
    .name('gpscopy')
    .description('Photo GPS copy tool: read coordinates from a photo (or a batch) with GPS and write them into other photos that lack GPS')
    .version(VERSION)
    .option('--lang <locale>', LANG_OPTION_DESCRIPTION)

  program
    .command('show')
    .description(t('show.commandDescription'))
    .argument('<files...>', 'photos, directories or glob patterns')
    .option('--no-recursive', 'do not recurse into subdirectories')
    .option('--lang <locale>', LANG_OPTION_DESCRIPTION)
    .action(async (patterns: string[], opts: { recursive: boolean }) => {
      const { files, warnings } = await collectInputs(patterns, { recursive: opts.recursive })
      printWarnings(warnings)
      if (files.length === 0) {
        console.error(t('cli.noImagesFound'))
        process.exitCode = 1
        return
      }
      const photos = await readPhotos(files)
      for (const p of photos) {
        const gps = hasGps(p) ? formatCoords(p.lat!, p.lon!) : t('common.noGps')
        const err = p.error ? `  ${t('common.readFailed', { error: p.error })}` : ''
        console.log(
          `${displayPath(p.path)}  [${formatKind(p.path)}]  ${gps}  ${formatTime(p.takenAt)}  ${p.model ?? t('common.none')}${err}`
        )
      }
    })

  program
    .command('scan')
    .description(t('scan.commandDescription'))
    .argument('<paths...>', 'photos, directories or glob patterns')
    .option('--json', 'output as JSON')
    .option('--all', 'also list photos that have GPS')
    .option('--no-recursive', 'do not recurse into subdirectories')
    .option('--lang <locale>', LANG_OPTION_DESCRIPTION)
    .action(async (patterns: string[], opts: { json: boolean; all: boolean; recursive: boolean }) => {
      const { files, warnings } = await collectInputs(patterns, { recursive: opts.recursive })
      if (!opts.json) printWarnings(warnings)
      const photos = await readPhotos(files)
      const noGps = photos.filter((p) => !hasGps(p) && !p.error)
      const withGps = photos.filter((p) => hasGps(p))
      const failed = photos.filter((p) => p.error)

      if (opts.json) {
        const out = {
          total: photos.length,
          withGps: withGps.length,
          noGps: noGps.length,
          failed: failed.length,
          photos: photos.map((p) => ({
            path: p.path,
            takenAt: p.takenAt ? p.takenAt.toISOString() : null,
            lat: p.lat,
            lon: p.lon,
            model: p.model,
            error: p.error ?? null
          }))
        }
        console.log(JSON.stringify(out, null, 2))
        return
      }

      console.log(
        t('scan.summary', {
          total: photos.length,
          withGps: withGps.length,
          noGps: noGps.length,
          failed: failed.length
        })
      )
      if (noGps.length > 0) {
        console.log(t('scan.withoutGps'))
        for (const p of noGps) {
          console.log(`  ${formatTime(p.takenAt)}  ${displayPath(p.path)}`)
        }
      }
      if (opts.all && withGps.length > 0) {
        console.log(t('scan.withGps'))
        for (const p of withGps) {
          console.log(`  ${formatTime(p.takenAt)}  ${formatCoords(p.lat!, p.lon!)}  ${displayPath(p.path)}`)
        }
      }
      if (failed.length > 0) {
        console.log(t('scan.failed'))
        for (const p of failed) {
          console.log(t('scan.failedItem', { path: displayPath(p.path), error: p.error ?? '' }))
        }
      }
    })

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

      // Skip unreadable targets (already reported as warnings) when planning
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

  program
    .command('log')
    .description(t('log.commandDescription'))
    .option('--limit <n>', 'number of most recent records to show', '20')
    .option('--json', 'output records as JSON')
    .option('--log <file>', LOG_OPTION_DESCRIPTION)
    .option('--lang <locale>', LANG_OPTION_DESCRIPTION)
    .action((opts: { limit: string; json?: boolean; log?: string }) => {
      const logPath = resolveLogPath(opts.log)
      if (!logPath) throw new Error(t('log.disabled'))
      const journal = new Journal({ path: logPath })
      const entries = journal.read()
      const limit = Number(opts.limit)
      if (!Number.isInteger(limit) || limit < 1) {
        throw new Error(t('log.errBadLimit', { value: opts.limit }))
      }
      const shown = entries.slice(-limit)
      if (opts.json) {
        console.log(JSON.stringify(shown, null, 2))
        return
      }
      if (entries.length === 0) {
        console.log(t('log.empty', { path: logPath }))
        return
      }
      console.log(t('log.title', { path: logPath, total: entries.length, shown: shown.length }))
      for (const e of shown) {
        console.log(
          t('log.entryLine', {
            time: formatTime(new Date(e.time)),
            runId: e.runId,
            mode: e.mode,
            donor: e.donor.path,
            target: e.targetPath,
            coords: formatCoords(e.donor.lat, e.donor.lon)
          })
        )
        const tags = Object.entries(e.written)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ')
        console.log(t('log.entryTags', { tags }))
      }
    })

  program
    .command('rollback')
    .description(t('rollback.commandDescription'))
    .option('--run <id>', 'run id to roll back (default: the most recent run)')
    .option('--dry-run', 'only print the plan; do not modify any files')
    .option('--log <file>', LOG_OPTION_DESCRIPTION)
    .option('--lang <locale>', LANG_OPTION_DESCRIPTION)
    .action(async (opts: { run?: string; dryRun?: boolean; log?: string }) => {
      const logPath = resolveLogPath(opts.log)
      if (!logPath) throw new Error(t('log.disabled'))
      const journal = new Journal({ path: logPath })
      const dryRun = opts.dryRun === true
      const entries = journal.read()
      if (entries.length === 0) {
        console.log(t('rollback.noEntries', { path: logPath }))
        return
      }
      const runId = opts.run ?? entries[entries.length - 1].runId
      const count = entries.filter((e) => e.runId === runId).length
      if (count === 0) {
        console.log(t('rollback.runNotFound', { runId }))
        return
      }
      console.log(t('rollback.header', { runId, count }))
      const summary = await rollbackRun({
        journal,
        runId,
        dryRun,
        onItem: (item) => {
          const target = displayPath(item.entry.targetPath)
          if (item.plan === 'restore-backup') {
            const backup = item.entry.backupPath ?? ''
            console.log(
              dryRun
                ? t('rollback.dryRestoreBackup', { target, backup })
                : t('rollback.lineRestoreBackup', { target, backup })
            )
          } else if (item.plan === 'restore-previous') {
            const prev = item.entry.target.previous
            const coords = formatCoords(prev.lat ?? 0, prev.lon ?? 0)
            console.log(
              dryRun
                ? t('rollback.dryRestorePrevious', { target, coords })
                : t('rollback.lineRestorePrevious', { target, coords })
            )
          } else if (item.plan === 'remove') {
            console.log(dryRun ? t('rollback.dryRemove', { target }) : t('rollback.lineRemove', { target }))
          } else if (item.plan === 'skip-changed') {
            console.log(t('rollback.lineSkippedChanged', { target }))
          } else if (item.plan === 'skip-missing') {
            console.log(t('rollback.lineSkippedMissing', { target }))
          } else {
            console.log(t('rollback.lineFailed', { target, error: item.error ?? '' }))
          }
        }
      })
      console.log('')
      if (dryRun) {
        console.log(t('rollback.dryRunSummary', { count: summary.total }))
      } else {
        console.log(
          t('rollback.done', {
            restored: summary.restoredBackup + summary.restoredPrevious,
            removed: summary.removed,
            skipped: summary.skipped,
            failed: summary.failed
          })
        )
      }
      if (summary.failed > 0) process.exitCode = 1
    })

  return program
}

async function main(): Promise<void> {
  // Resolve language before parsing so --lang works before or after the subcommand
  const { locale, invalid } = resolveLocale(process.argv.slice(2))
  setLocale(locale)
  if (invalid !== undefined) {
    console.error(
      t('common.error', {
        message: t('cli.unsupportedLocale', { value: invalid, available: LOCALES.join(', ') })
      })
    )
    process.exitCode = 1
    return
  }
  try {
    const program = createProgram()
    await program.parseAsync(process.argv)
  } catch (e) {
    console.error(t('common.error', { message: e instanceof Error ? e.message : String(e) }))
    process.exitCode = 1
  } finally {
    await shutdownExifTool().catch(() => undefined)
  }
}

void main()
