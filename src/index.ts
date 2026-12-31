/**
 * Public programmatic API of gpscopy (for scripts, tests, or a future GUI wrapper).
 * The CLI entry point lives in ./cli.ts.
 */

// shared primitives
export * from './core/types.js'
export * from './core/extensions.js'
export * from './core/format.js'
export * from './core/resolve.js'

// EXIF read / write / remove
export * from './exif/index.js'

// planning, apply, journal, rollback
export * from './operations/index.js'

// localization
export {
  DEFAULT_LOCALE,
  LOCALES,
  getLocale,
  normalizeLocale,
  resolveLocale,
  setLocale,
  t
} from './i18n/index.js'
export type { Locale, LocaleResolution, MessageKey } from './i18n/index.js'

export { VERSION } from './version.js'
