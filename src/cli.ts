#!/usr/bin/env node
import { LOCALES, resolveLocale, setLocale, t } from './i18n/index.js'
import { createProgram } from './commands/program.js'
import { shutdownExifTool } from './exif/index.js'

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
