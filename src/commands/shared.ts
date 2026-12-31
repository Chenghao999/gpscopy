import * as path from 'node:path'
import { t } from '../i18n/index.js'

export const LANG_OPTION_DESCRIPTION = 'Output language: en (default), zh-CN'
export const LOG_OPTION_DESCRIPTION =
  'operation journal file (default: ~/.gpscopy/journal.jsonl; env GPSCOPY_LOG, "off" disables)'

/** Path relative to the current working directory when inside it, else the absolute path. */
export function displayPath(p: string): string {
  const rel = path.relative(process.cwd(), p)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return p
  return rel
}

export function printWarnings(warnings: string[]): void {
  for (const w of warnings) console.error(t('common.warning', { message: w }))
}
