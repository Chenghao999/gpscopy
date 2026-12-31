import type { Command } from 'commander'
import { formatCoords, formatTime } from '../core/format.js'
import { Journal, resolveLogPath } from '../operations/journal.js'
import { t } from '../i18n/index.js'
import { LANG_OPTION_DESCRIPTION, LOG_OPTION_DESCRIPTION } from './shared.js'

export function registerLog(program: Command): void {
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
}
