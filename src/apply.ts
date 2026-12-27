import * as fs from 'node:fs'
import * as path from 'node:path'
import { writeGps } from './exif.js'
import { PlannedFix } from './match.js'
import { relativeToBase } from './resolve.js'
import { hasGps } from './types.js'
import { formatCoords } from './format.js'

export interface ApplyOptions {
  mode: 'inplace' | 'copy'
  outputDir?: string
  /** 原地写入前备份为 <文件名>.orig */
  backup: boolean
  onResult?: (r: ResultLine) => void
}

export interface ResultLine {
  fix: PlannedFix
  status: 'written' | 'copied' | 'skipped' | 'failed'
  message: string
}

export interface ApplySummary {
  written: number
  copied: number
  skipped: number
  failed: number
  failures: { path: string; error: string }[]
}

function isExists(p: string): boolean {
  try {
    fs.accessSync(p)
    return true
  } catch {
    return false
  }
}

function copyPreserveTimes(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
  const st = fs.statSync(src)
  fs.utimesSync(dest, st.atime, st.mtime)
}

export async function applyFixes(fixes: PlannedFix[], opts: ApplyOptions): Promise<ApplySummary> {
  const summary: ApplySummary = { written: 0, copied: 0, skipped: 0, failed: 0, failures: [] }
  const emit = (r: ResultLine): void => {
    opts.onResult?.(r)
    if (r.status === 'written') summary.written++
    else if (r.status === 'copied') summary.copied++
    else if (r.status === 'skipped') summary.skipped++
    else {
      summary.failed++
      summary.failures.push({ path: r.fix.target.path, error: r.message })
    }
  }

  for (const fix of fixes) {
    const target = fix.target
    const wantsWrite = fix.action === 'write' && fix.donor !== null

    if (opts.mode === 'inplace') {
      if (!wantsWrite) {
        emit({ fix, status: 'skipped', message: fix.note ?? '跳过' })
        continue
      }
      const donor = fix.donor!
      let backupPath: string | null = null
      if (opts.backup) {
        backupPath = target.path + '.orig'
        if (isExists(backupPath)) {
          emit({ fix, status: 'failed', message: `备份文件已存在：${backupPath}` })
          continue
        }
      }
      try {
        if (backupPath) fs.copyFileSync(target.path, backupPath)
      } catch (e) {
        emit({ fix, status: 'failed', message: `创建备份失败：${e instanceof Error ? e.message : String(e)}` })
        continue
      }
      const res = await writeGps(target.path, donor.lat!, donor.lon!)
      if (!res.ok) {
        emit({ fix, status: 'failed', message: res.error ?? '写入失败' })
        continue
      }
      emit({
        fix,
        status: 'written',
        message: `写入 ${formatCoords(donor.lat!, donor.lon!)}${fix.timeDiffMs !== null ? '' : '（供体无拍摄时间）'}`
      })
      continue
    }

    // copy 模式：所有目标都复制到输出目录，需要修复的在副本上写 GPS，已有 GPS 的原样复制
    if (!opts.outputDir) {
      emit({ fix, status: 'failed', message: '复制模式缺少输出目录' })
      continue
    }
    const dest = path.join(opts.outputDir, relativeToBase(target))
    if (isExists(dest)) {
      emit({ fix, status: 'failed', message: `输出文件已存在：${dest}` })
      continue
    }
    try {
      copyPreserveTimes(target.path, dest)
    } catch (e) {
      emit({ fix, status: 'failed', message: `复制失败：${e instanceof Error ? e.message : String(e)}` })
      continue
    }
    if (!wantsWrite) {
      const has = hasGps(target)
      emit({ fix, status: 'copied', message: has ? '原样复制（已有 GPS）' : `原样复制（${fix.note ?? '跳过'}）` })
      continue
    }
    const donor = fix.donor!
    const res = await writeGps(dest, donor.lat!, donor.lon!)
    if (!res.ok) {
      emit({ fix, status: 'failed', message: `${res.error ?? '写入失败'}（副本位于 ${dest}）` })
      continue
    }
    emit({ fix, status: 'written', message: `写入副本 ${formatCoords(donor.lat!, donor.lon!)} → ${dest}` })
  }

  return summary
}
