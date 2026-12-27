import { PhotoInfo, hasGps } from './types.js'

export type PlanAction = 'write' | 'skip-has-gps' | 'skip-too-far' | 'skip-no-time'

export interface PlannedFix {
  target: PhotoInfo
  donor: PhotoInfo | null
  timeDiffMs: number | null
  action: PlanAction
  /** 跳过原因或补充说明 */
  note?: string
}

export interface PlanOptions {
  /** 单供体模式：所有目标都用这张有 GPS 的照片 */
  singleDonor?: PhotoInfo
  /** 就近模式：从这些供体中按拍摄时间选最近的一张 */
  nearestDonors?: PhotoInfo[]
  /** 就近模式的最大时间差（毫秒），null 表示不限制 */
  maxDiffMs?: number | null
  /** 已有 GPS 的目标也覆盖写入 */
  overwrite?: boolean
}

export function timeDiff(a: Date | null, b: Date | null): number | null {
  if (!a || !b) return null
  const diff = Math.abs(a.getTime() - b.getTime())
  return Number.isFinite(diff) ? diff : null
}

export function planFixes(targets: PhotoInfo[], opts: PlanOptions): PlannedFix[] {
  const overwrite = opts.overwrite === true

  if (!opts.nearestDonors) {
    const donor = opts.singleDonor
    if (!donor || !hasGps(donor)) {
      throw new Error('缺少有效的供体照片（供体必须带 GPS 坐标）')
    }
    return targets.map((target) => {
      const diff = timeDiff(target.takenAt, donor.takenAt)
      if (hasGps(target) && !overwrite) {
        return { target, donor, timeDiffMs: diff, action: 'skip-has-gps', note: '已有 GPS' }
      }
      return { target, donor, timeDiffMs: diff, action: 'write' }
    })
  }

  const donors = opts.nearestDonors.filter((d) => hasGps(d))
  if (donors.length === 0) {
    throw new Error('就近模式需要至少一张带 GPS 的供体照片')
  }
  const usableDonors = donors.filter((d) => d.takenAt !== null)
  const maxDiff = opts.maxDiffMs ?? null

  return targets.map((target) => {
    if (hasGps(target) && !overwrite) {
      return {
        target,
        donor: null,
        timeDiffMs: null,
        action: 'skip-has-gps',
        note: '已有 GPS'
      }
    }
    if (usableDonors.length === 0) {
      return { target, donor: null, timeDiffMs: null, action: 'skip-no-time', note: '供体没有拍摄时间' }
    }
    if (target.takenAt === null) {
      return { target, donor: null, timeDiffMs: null, action: 'skip-no-time', note: '目标没有拍摄时间，无法按时间匹配' }
    }

    let best: PhotoInfo | null = null
    let bestDiff: number | null = null
    for (const d of usableDonors) {
      const diff = timeDiff(target.takenAt, d.takenAt)
      if (diff === null) continue
      if (bestDiff === null || diff < bestDiff) {
        best = d
        bestDiff = diff
      }
    }
    if (!best || bestDiff === null) {
      return { target, donor: null, timeDiffMs: null, action: 'skip-no-time', note: '无法计算时间差' }
    }
    if (maxDiff !== null && maxDiff > 0 && bestDiff > maxDiff) {
      return {
        target,
        donor: best,
        timeDiffMs: bestDiff,
        action: 'skip-too-far',
        note: `最近供体相差超过上限`
      }
    }
    return { target, donor: best, timeDiffMs: bestDiff, action: 'write' }
  })
}
