import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_LOCALE,
  getLocale,
  LOCALES,
  normalizeLocale,
  resolveLocale,
  setLocale,
  t
} from '../src/i18n/index.js'
import { en } from '../src/i18n/en.js'
import { zhCN } from '../src/i18n/zh-CN.js'

afterEach(() => {
  setLocale(DEFAULT_LOCALE)
})

describe('message catalogs', () => {
  it('English is the default locale', () => {
    expect(DEFAULT_LOCALE).toBe('en')
    expect(getLocale()).toBe('en')
  })

  it('zh-CN translates every English message key (no missing or extra keys)', () => {
    const enKeys = Object.keys(en).sort()
    const zhKeys = Object.keys(zhCN).sort()
    expect(zhKeys).toEqual(enKeys)
    for (const key of enKeys) {
      expect(zhCN[key as keyof typeof en], key).toBeTruthy()
    }
  })

  it('zh-CN keeps the same {placeholders} as the English source', () => {
    const placeholders = (s: string): string[] =>
      [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(zhCN[key]), key).toEqual(placeholders(en[key]))
    }
  })
})

describe('t()', () => {
  it('returns English messages by default and interpolates placeholders', () => {
    expect(t('common.noGps')).toBe('No GPS')
    expect(t('scan.summary', { total: 163, withGps: 140, noGps: 23, failed: 0 })).toBe(
      'Scanned 163 photos: 140 with GPS, 23 without GPS, 0 failed to read'
    )
  })

  it('returns Chinese messages after setLocale("zh-CN")', () => {
    setLocale('zh-CN')
    expect(t('common.noGps')).toBe('无 GPS')
    expect(t('apply.dryRun', { count: 22 })).toBe('dry-run：将写入 22 张，未修改任何文件。')
  })

  it('leaves unknown placeholders untouched', () => {
    expect(t('common.warning', {})).toBe('Warning: {message}')
  })
})

describe('locale resolution', () => {
  it('normalizes common language tags', () => {
    expect(normalizeLocale('en')).toBe('en')
    expect(normalizeLocale('en-US')).toBe('en')
    expect(normalizeLocale('zh')).toBe('zh-CN')
    expect(normalizeLocale('zh-CN')).toBe('zh-CN')
    expect(normalizeLocale('zh_CN')).toBe('zh-CN')
    expect(normalizeLocale('zh-Hans')).toBe('zh-CN')
    expect(normalizeLocale('fr')).toBeNull()
    expect(normalizeLocale('')).toBeNull()
  })

  it('defaults to English when nothing is requested', () => {
    expect(resolveLocale([], {})).toEqual({ locale: 'en' })
  })

  it('reads --lang before or after the subcommand, and --lang=<tag>', () => {
    expect(resolveLocale(['--lang', 'zh-CN', 'scan', '.'], {})).toEqual({ locale: 'zh-CN' })
    expect(resolveLocale(['scan', '.', '--lang', 'zh'], {})).toEqual({ locale: 'zh-CN' })
    expect(resolveLocale(['apply', '--lang=zh-CN', '.'], {})).toEqual({ locale: 'zh-CN' })
  })

  it('falls back to GPSCOPY_LANG, with --lang taking priority', () => {
    expect(resolveLocale([], { GPSCOPY_LANG: 'zh-CN' })).toEqual({ locale: 'zh-CN' })
    expect(resolveLocale(['--lang', 'en', 'scan', '.'], { GPSCOPY_LANG: 'zh-CN' })).toEqual({
      locale: 'en'
    })
  })

  it('reports unsupported language tags and falls back to English', () => {
    expect(resolveLocale(['--lang', 'fr'], {})).toEqual({ locale: 'en', invalid: 'fr' })
  })

  it('exposes the supported locale list', () => {
    expect(LOCALES).toEqual(['en', 'zh-CN'])
  })
})
