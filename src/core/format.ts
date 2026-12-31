import { t } from '../i18n/index.js'

export function formatCoords(lat: number, lon: number): string {
  return `${lat.toFixed(6)}, ${lon.toFixed(6)}`
}

export function formatTime(d: Date | null): string {
  if (!d) return '—'
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function formatDiff(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—'
  const s = Math.round(ms / 1000)
  if (s < 60) return t('format.seconds', { seconds: s })
  const m = Math.floor(s / 60)
  if (m < 60) {
    return t('format.minutes', { minutes: m, seconds: String(s % 60).padStart(2, '0') })
  }
  const h = Math.floor(m / 60)
  if (h < 24) {
    return t('format.hours', { hours: h, minutes: String(m % 60).padStart(2, '0') })
  }
  const d = Math.floor(h / 24)
  return t('format.days', { days: d, hours: h % 24 })
}

/**
 * Parse a duration string: supports "30m", "2h", "1h30m", "1d", "90s";
 * a bare number is treated as minutes.
 * Returns null if invalid; 0 means no limit.
 */
export function parseDurationMs(text: string): number | null {
  const tRaw = text.trim().toLowerCase()
  if (tRaw === '' || tRaw === '0' || tRaw === 'off' || tRaw === 'none') return 0
  if (/^\d+(\.\d+)?$/.test(tRaw)) return Math.round(Number(tRaw) * 60_000)
  const compact = tRaw.replace(/\s+/g, '')
  const re = /(\d+(?:\.\d+)?)([smhd])/g
  let total = 0
  let consumed = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(compact)) !== null) {
    const n = Number(m[1])
    const unit = m[2]
    consumed += m[0].length
    total += n * (unit === 's' ? 1000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000)
  }
  if (consumed !== compact.length) return null
  return total
}
