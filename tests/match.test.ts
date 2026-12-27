import { describe, expect, it } from 'vitest'
import { planFixes } from '../src/match.js'
import type { PhotoInfo } from '../src/types.js'

function photo(over: Partial<PhotoInfo> & { path: string }): PhotoInfo {
  return {
    baseDir: '/tmp',
    filename: over.path.split('/').pop() ?? over.path,
    takenAt: null,
    takenAtRaw: null,
    lat: null,
    lon: null,
    model: null,
    ...over
  }
}

const at = (s: string): Date => new Date(`2026-12-20T${s}`)

const donor = photo({
  path: '/d/donor.ARW',
  takenAt: at('16:44:49'),
  lat: 34.57655,
  lon: 112.45132
})

describe('planFixes 单供体模式', () => {
  it('无 GPS 的目标全部写入，并计算时间差', () => {
    const targets = [
      photo({ path: '/t/a.ARW', takenAt: at('16:40:00') }),
      photo({ path: '/t/b.ARW', takenAt: at('17:00:00') })
    ]
    const fixes = planFixes(targets, { singleDonor: donor })
    expect(fixes.map((f) => f.action)).toEqual(['write', 'write'])
    expect(fixes[0].donor?.path).toBe('/d/donor.ARW')
    expect(fixes[0].timeDiffMs).toBe((44 * 60 + 49 - (40 * 60)) * 1000)
  })

  it('已有 GPS 的目标默认跳过，overwrite 时覆盖写入', () => {
    const target = photo({ path: '/t/has.ARW', takenAt: at('16:44:49'), lat: 1, lon: 2 })
    expect(planFixes([target], { singleDonor: donor })[0].action).toBe('skip-has-gps')
    expect(planFixes([target], { singleDonor: donor, overwrite: true })[0].action).toBe('write')
  })

  it('目标或供体缺少时间时 timeDiffMs 为 null', () => {
    const target = photo({ path: '/t/notime.ARW', takenAt: null })
    const fix = planFixes([target], { singleDonor: donor })[0]
    expect(fix.action).toBe('write')
    expect(fix.timeDiffMs).toBeNull()
  })

  it('供体没有 GPS 时抛错', () => {
    const bad = photo({ path: '/d/bad.ARW', takenAt: at('16:00:00') })
    expect(() => planFixes([], { singleDonor: bad })).toThrow()
  })
})

describe('planFixes 就近模式', () => {
  const donorA = photo({ path: '/d/a.ARW', takenAt: at('16:00:00'), lat: 30, lon: 110 })
  const donorB = photo({ path: '/d/b.ARW', takenAt: at('17:00:00'), lat: 31, lon: 111 })
  const donorNoTime = photo({ path: '/d/nt.ARW', takenAt: null, lat: 32, lon: 112 })

  it('选择拍摄时间最近的供体', () => {
    const targets = [
      photo({ path: '/t/early.ARW', takenAt: at('16:10:00') }),
      photo({ path: '/t/late.ARW', takenAt: at('16:52:00') })
    ]
    const fixes = planFixes(targets, { nearestDonors: [donorA, donorB, donorNoTime] })
    expect(fixes[0].donor?.path).toBe('/d/a.ARW')
    expect(fixes[1].donor?.path).toBe('/d/b.ARW')
    expect(fixes[0].timeDiffMs).toBe(10 * 60_000)
    expect(fixes[1].timeDiffMs).toBe(8 * 60_000)
  })

  it('超过 maxDiffMs 时跳过，边界值仍然写入', () => {
    const targets = [
      photo({ path: '/t/over.ARW', takenAt: at('16:31:00') }),
      photo({ path: '/t/edge.ARW', takenAt: at('16:30:00') })
    ]
    const fixes = planFixes(targets, { nearestDonors: [donorA], maxDiffMs: 30 * 60_000 })
    expect(fixes[0].action).toBe('skip-too-far')
    expect(fixes[0].donor?.path).toBe('/d/a.ARW')
    expect(fixes[1].action).toBe('write')
  })

  it('不限时间差（maxDiffMs = null）时远距离也写入', () => {
    const target = photo({ path: '/t/old.ARW', takenAt: new Date('2020-01-01T00:00:00') })
    const fix = planFixes([target], { nearestDonors: [donorA], maxDiffMs: null })[0]
    expect(fix.action).toBe('write')
  })

  it('目标没有拍摄时间时跳过', () => {
    const target = photo({ path: '/t/notime.ARW', takenAt: null })
    const fix = planFixes([target], { nearestDonors: [donorA] })[0]
    expect(fix.action).toBe('skip-no-time')
  })

  it('供体都没有拍摄时间时跳过', () => {
    const target = photo({ path: '/t/x.ARW', takenAt: at('16:00:00') })
    const fix = planFixes([target], { nearestDonors: [donorNoTime] })[0]
    expect(fix.action).toBe('skip-no-time')
  })

  it('已有 GPS 的目标默认跳过，overwrite 时参与就近匹配', () => {
    const target = photo({ path: '/t/has.ARW', takenAt: at('16:01:00'), lat: 1, lon: 2 })
    expect(planFixes([target], { nearestDonors: [donorA] })[0].action).toBe('skip-has-gps')
    const fix = planFixes([target], { nearestDonors: [donorA], overwrite: true })[0]
    expect(fix.action).toBe('write')
    expect(fix.donor?.path).toBe('/d/a.ARW')
  })

  it('没有带 GPS 的供体时抛错', () => {
    const plain = photo({ path: '/t/plain.ARW', takenAt: at('16:00:00') })
    expect(() => planFixes([plain], { nearestDonors: [plain] })).toThrow()
  })
})
