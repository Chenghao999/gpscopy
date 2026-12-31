import type { Command } from 'commander'
import { collectInputs } from '../core/resolve.js'
import { readPhotos } from '../exif/index.js'
import { formatCoords, formatTime } from '../core/format.js'
import { hasGps } from '../core/types.js'
import { formatKind } from '../core/extensions.js'
import { t } from '../i18n/index.js'
import { LANG_OPTION_DESCRIPTION, displayPath, printWarnings } from './shared.js'

export function registerShow(program: Command): void {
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
}
