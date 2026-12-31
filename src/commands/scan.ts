import type { Command } from 'commander'
import { collectInputs } from '../core/resolve.js'
import { readPhotos } from '../exif/index.js'
import { formatCoords, formatTime } from '../core/format.js'
import { hasGps } from '../core/types.js'
import { t } from '../i18n/index.js'
import { LANG_OPTION_DESCRIPTION, displayPath, printWarnings } from './shared.js'

export function registerScan(program: Command): void {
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
}
