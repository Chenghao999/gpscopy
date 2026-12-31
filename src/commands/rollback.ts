import type { Command } from 'commander'
import { formatCoords } from '../core/format.js'
import { Journal, resolveLogPath } from '../operations/journal.js'
import { rollbackRun } from '../operations/rollback.js'
import { t } from '../i18n/index.js'
import { LANG_OPTION_DESCRIPTION, LOG_OPTION_DESCRIPTION, displayPath } from './shared.js'

export function registerRollback(program: Command): void {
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
}
