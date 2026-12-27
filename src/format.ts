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
  if (s < 60) return `${s}秒`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}分${String(s % 60).padStart(2, '0')}秒`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}小时${String(m % 60).padStart(2, '0')}分`
  const d = Math.floor(h / 24)
  return `${d}天${h % 24}小时`
}

/**
 * 解析时长：支持 "30m"、"2h"、"1h30m"、"1d"、"90s"，纯数字按分钟。
 * 返回 null 表示非法；0 表示不限制。
 */
export function parseDurationMs(text: string): number | null {
  const t = text.trim().toLowerCase()
  if (t === '' || t === '0' || t === 'off' || t === 'none') return 0
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60_000)
  const compact = t.replace(/\s+/g, '')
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
