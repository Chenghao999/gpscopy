import { t } from '../i18n/index.js'
import { PhotoInfo, hasGps } from '../core/types.js'

export type PlanAction = 'write' | 'skip-has-gps' | 'skip-too-far' | 'skip-no-time'

export interface PlannedFix {
  target: PhotoInfo
  donor: PhotoInfo | null
  timeDiffMs: number | null
  action: PlanAction
  /** Reason for skipping or an extra note */
  note?: string
}

export interface PlanOptions {
  /** Single-donor mode: every target uses this photo's GPS */
  singleDonor?: PhotoInfo
  /** Nearest mode: pick the closest donor by shooting time from these photos */
  nearestDonors?: PhotoInfo[]
  /** Nearest mode: maximum time difference (ms); null means no limit */
  maxDiffMs?: number | null
  /** Also overwrite photos that already have GPS */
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
      throw new Error(t('match.errNoValidDonor'))
    }
    return targets.map((target) => {
      const diff = timeDiff(target.takenAt, donor.takenAt)
      if (hasGps(target) && !overwrite) {
        return { target, donor, timeDiffMs: diff, action: 'skip-has-gps', note: t('match.noteHasGps') }
      }
      return { target, donor, timeDiffMs: diff, action: 'write' }
    })
  }

  const donors = opts.nearestDonors.filter((d) => hasGps(d))
  if (donors.length === 0) {
    throw new Error(t('match.errNearestNeedsDonor'))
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
        note: t('match.noteHasGps')
      }
    }
    if (usableDonors.length === 0) {
      return {
        target,
        donor: null,
        timeDiffMs: null,
        action: 'skip-no-time',
        note: t('match.noteDonorNoTime')
      }
    }
    if (target.takenAt === null) {
      return {
        target,
        donor: null,
        timeDiffMs: null,
        action: 'skip-no-time',
        note: t('match.noteTargetNoTime')
      }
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
      return {
        target,
        donor: null,
        timeDiffMs: null,
        action: 'skip-no-time',
        note: t('match.noteCannotComputeDiff')
      }
    }
    if (maxDiff !== null && maxDiff > 0 && bestDiff > maxDiff) {
      return {
        target,
        donor: best,
        timeDiffMs: bestDiff,
        action: 'skip-too-far',
        note: t('match.noteTooFar')
      }
    }
    return { target, donor: best, timeDiffMs: bestDiff, action: 'write' }
  })
}
