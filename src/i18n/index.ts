import { en } from './en.js'
import type { MessageKey } from './en.js'
import { zhCN } from './zh-CN.js'

export type { MessageKey }

/** Supported output languages. English is the default; zh-CN is the Chinese translation. */
export type Locale = 'en' | 'zh-CN'

export const LOCALES: readonly Locale[] = ['en', 'zh-CN']
export const DEFAULT_LOCALE: Locale = 'en'

const catalogs: Record<Locale, Record<MessageKey, string>> = {
  en,
  'zh-CN': zhCN
}

let currentLocale: Locale = DEFAULT_LOCALE

export function setLocale(locale: Locale): void {
  currentLocale = locale
}

export function getLocale(): Locale {
  return currentLocale
}

/**
 * Normalize a user-supplied language tag to a supported locale.
 * Accepts things like "en", "en-US", "zh", "zh-CN", "zh_CN", "zh-Hans".
 * Returns null for unsupported tags.
 */
export function normalizeLocale(input: string | null | undefined): Locale | null {
  if (!input) return null
  const v = input.trim().toLowerCase().replace(/_/g, '-')
  if (v === 'en' || v.startsWith('en-')) return 'en'
  if (v === 'zh' || v.startsWith('zh-')) return 'zh-CN'
  return null
}

export interface LocaleResolution {
  locale: Locale
  /** Present when the requested tag was not supported (locale falls back to default). */
  invalid?: string
}

/**
 * Resolve the output language from CLI args and environment variables.
 * Priority: `--lang <tag>` / `--lang=<tag>` in argv > `GPSCOPY_LANG` env > default (English).
 * We scan argv directly so `--lang` works before or after the subcommand.
 */
export function resolveLocale(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env
): LocaleResolution {
  let requested: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--lang') {
      requested = argv[i + 1]
      break
    }
    if (arg.startsWith('--lang=')) {
      requested = arg.slice('--lang='.length)
      break
    }
  }
  if (requested === undefined) requested = env.GPSCOPY_LANG
  if (requested === undefined || requested === '') return { locale: DEFAULT_LOCALE }

  const locale = normalizeLocale(requested)
  if (locale === null) return { locale: DEFAULT_LOCALE, invalid: requested }
  return { locale }
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  )
}

/** Translate a message key in the current locale, filling {placeholders}. */
export function t(
  key: MessageKey,
  params?: Record<string, string | number>
): string {
  const catalog = catalogs[currentLocale]
  const template = catalog[key] ?? en[key]
  return interpolate(template, params)
}
