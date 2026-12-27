#!/usr/bin/env node
import { Command } from 'commander'
import * as path from 'node:path'
import { collectInputs, InputFile, relativeToBase } from './resolve.js'
import { readPhotos, shutdownExifTool } from './exif.js'
import { formatCoords, formatDiff, formatTime, parseDurationMs } from './format.js'
import { PlanAction, planFixes, PlannedFix } from './match.js'
import { applyFixes } from './apply.js'
import { hasGps, PhotoInfo } from './types.js'
import { formatKind } from './extensions.js'

const VERSION = '0.1.0'

function displayPath(p: string): string {
  const rel = path.relative(process.cwd(), p)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return p
  return rel
}

function pad(s: string, width: number): string {
  // 粗略对齐：中文按 2 列宽
  let w = 0
  for (const ch of s) w += ch.charCodeAt(0) > 0x2e7f ? 2 : 1
  return s + ' '.repeat(Math.max(0, width - w))
}

function printWarnings(warnings: string[]): void {
  for (const w of warnings) console.error(`警告：${w}`)
}

function actionText(fix: PlannedFix, copyMode: boolean): string {
  if (copyMode) return fix.action === 'write' ? '写入副本' : '原样复制'
  switch (fix.action) {
    case 'write':
      return '写入'
    case 'skip-has-gps':
      return '跳过（已有 GPS）'
    case 'skip-too-far':
      return '跳过（超过时间上限）'
    case 'skip-no-time':
      return '跳过（无拍摄时间）'
  }
}

const program = new Command()

program
  .name('gpscopy')
  .description('照片 GPS 复制工具：从一张（或一批）带 GPS 的照片读取坐标，批量写入其他照片')
  .version(VERSION)

program
  .command('show')
  .description('显示照片的 GPS 坐标和拍摄时间')
  .argument('<files...>', '照片文件、目录或通配符')
  .option('--no-recursive', '目录不递归子目录')
  .action(async (patterns: string[], opts: { recursive: boolean }) => {
    const { files, warnings } = await collectInputs(patterns, { recursive: opts.recursive })
    printWarnings(warnings)
    if (files.length === 0) {
      console.error('没有找到图片。')
      process.exitCode = 1
      return
    }
    const photos = await readPhotos(files)
    for (const p of photos) {
      const gps = hasGps(p) ? formatCoords(p.lat!, p.lon!) : '无 GPS'
      const err = p.error ? `  读取失败：${p.error}` : ''
      console.log(
        `${displayPath(p.path)}  [${formatKind(p.path)}]  ${gps}  ${formatTime(p.takenAt)}  ${p.model ?? '—'}${err}`
      )
    }
  })

program
  .command('scan')
  .description('扫描目录，列出哪些照片有 GPS、哪些没有')
  .argument('<paths...>', '照片文件、目录或通配符')
  .option('--json', '以 JSON 输出')
  .option('--all', '同时列出有 GPS 的照片')
  .option('--no-recursive', '目录不递归子目录')
  .action(async (patterns: string[], opts: { json: boolean; all: boolean; recursive: boolean }) => {
    const { files, warnings } = await collectInputs(patterns, { recursive: opts.recursive })
    if (!opts.json) printWarnings(warnings)
    const photos = await readPhotos(files)
    const noGps = photos.filter((p) => !hasGps(p) && !p.error)
    const withGps = photos.filter((p) => hasGps(p))
    const failed = photos.filter((p) => p.error)

    if (opts.json) {
      const out = {
        total: photos.length,
        withGps: withGps.length,
        noGps: noGps.length,
        failed: failed.length,
        photos: photos.map((p) => ({
          path: p.path,
          takenAt: p.takenAt ? p.takenAt.toISOString() : null,
          lat: p.lat,
          lon: p.lon,
          model: p.model,
          error: p.error ?? null
        }))
      }
      console.log(JSON.stringify(out, null, 2))
      return
    }

    console.log(
      `扫描 ${photos.length} 张照片：有 GPS ${withGps.length}，无 GPS ${noGps.length}，读取失败 ${failed.length}`
    )
    if (noGps.length > 0) {
      console.log('无 GPS：')
      for (const p of noGps) {
        console.log(`  ${formatTime(p.takenAt)}  ${displayPath(p.path)}`)
      }
    }
    if (opts.all && withGps.length > 0) {
      console.log('有 GPS：')
      for (const p of withGps) {
        console.log(`  ${formatTime(p.takenAt)}  ${formatCoords(p.lat!, p.lon!)}  ${displayPath(p.path)}`)
      }
    }
    if (failed.length > 0) {
      console.log('读取失败：')
      for (const p of failed) console.log(`  ${displayPath(p.path)}：${p.error}`)
    }
  })

program
  .command('apply')
  .description('把供体的 GPS 坐标写入目标照片（默认原地写入；加 --output 则复制到输出目录再写）')
  .argument('[targets...]', '目标照片：文件、目录或通配符')
  .option('--from <path>', '供体：带 GPS 的照片、目录或通配符')
  .option('--nearest', '按拍摄时间就近匹配供体（可提供多个供体；不给 --from 时自动使用目标中的有 GPS 照片）')
  .option('--max-diff <duration>', '就近模式的时间差上限，如 30m、2h、1d；0 表示不限制', '30m')
  .option('--output <dir>', '复制模式：不改原文件，把结果按原目录结构输出到该目录')
  .option('--backup', '原地写入前备份原文件为 <文件名>.orig')
  .option('--overwrite', '已有 GPS 的照片也覆盖写入')
  .option('--dry-run', '只显示计划，不修改任何文件')
  .option('--no-recursive', '目录不递归子目录')
  .action(async (targets: string[], opts: {
    from?: string
    nearest?: boolean
    maxDiff: string
    output?: string
    backup?: boolean
    overwrite?: boolean
    dryRun?: boolean
    recursive: boolean
  }) => {
    const nearest = opts.nearest === true
    const overwrite = opts.overwrite === true
    const dryRun = opts.dryRun === true
    const copyMode = typeof opts.output === 'string'
    const outputDir = copyMode ? path.resolve(opts.output!) : undefined

    const maxDiffMs = parseDurationMs(opts.maxDiff)
    if (maxDiffMs === null) {
      throw new Error(`无法解析 --max-diff：${opts.maxDiff}（示例：30m、2h、1d、0 表示不限制）`)
    }

    if (targets.length === 0 && !opts.from) {
      throw new Error('请指定目标照片（文件/目录/通配符），并可用 --from 指定供体')
    }
    if (targets.length === 0 && !nearest) {
      throw new Error('只给了 --from 供体，请再指定目标照片；或加 --nearest 把同一批路径当作目标与供体')
    }

    // 目标
    const targetPatterns = targets.length > 0 ? targets : [opts.from!]
    const targetInputs = await collectInputs(targetPatterns, { recursive: opts.recursive })
    printWarnings(targetInputs.warnings)
    if (targetInputs.files.length === 0) {
      throw new Error('没有找到目标照片')
    }

    // 供体
    let donorInputs: InputFile[] | null = null
    if (opts.from) {
      const fromResult = await collectInputs([opts.from], { recursive: opts.recursive })
      printWarnings(fromResult.warnings)
      donorInputs = fromResult.files
      if (donorInputs.length === 0) throw new Error(`没有从 --from 找到照片：${opts.from}`)
    }

    const targetsInfo: PhotoInfo[] = await readPhotos(targetInputs.files)
    const donorInfos: PhotoInfo[] = donorInputs ? await readPhotos(donorInputs) : []

    // 过滤掉目标与供体里的重复（供体集合内部去重）
    const triedToRead = targetsInfo.filter((p) => p.error)
    for (const p of triedToRead) console.error(`警告：读取失败 ${displayPath(p.path)}：${p.error}`)

    let donorsForPlan: PhotoInfo[]
    if (nearest) {
      if (donorInputs) {
        donorsForPlan = donorInfos.filter(hasGps)
      } else {
        donorsForPlan = targetsInfo.filter(hasGps)
      }
      if (donorsForPlan.length === 0) {
        throw new Error(
          donorInputs
            ? '--from 里没有带 GPS 的照片，无法就近匹配'
            : '目标里没有带 GPS 的照片，无法就近匹配；请用 --from 指定供体'
        )
      }
    } else {
      if (!donorInputs) throw new Error('单供体模式需要 --from 指定一张带 GPS 的照片（或用 --nearest）')
      donorsForPlan = donorInfos.filter(hasGps)
      if (donorsForPlan.length === 0) throw new Error('供体照片没有 GPS 坐标')
      if (donorsForPlan.length > 1) {
        throw new Error(
          `供体里有 ${donorsForPlan.length} 张带 GPS 的照片，请只指定一张，或加 --nearest 按时间就近匹配`
        )
      }
    }

    const fixes = planFixes(targetsInfo, nearest
      ? { nearestDonors: donorsForPlan, maxDiffMs: maxDiffMs > 0 ? maxDiffMs : null, overwrite }
      : { singleDonor: donorsForPlan[0], overwrite })

    // 打印计划
    if (!nearest) {
      const d = donorsForPlan[0]
      console.log(
        `供体：${displayPath(d.path)}  ${formatCoords(d.lat!, d.lon!)}  ${formatTime(d.takenAt)}  ${d.model ?? '—'}`
      )
    } else {
      const limitText = maxDiffMs > 0 ? `最大时间差 ${formatDiff(maxDiffMs)}` : '不限时间差'
      console.log(`就近匹配：${donorsForPlan.length} 张供体，${limitText}`)
    }

    const rows = fixes.filter((f) => f.action !== 'skip-has-gps' || copyMode)
    const writeCount = fixes.filter((f) => f.action === 'write').length
    if (rows.length > 0) {
      const header = ['动作', '目标', '拍摄时间', '供体', '时间差']
      const tableRows = rows.map((f) => [
        actionText(f, copyMode),
        relativeToBase(f.target),
        formatTime(f.target.takenAt),
        f.donor ? `${path.basename(f.donor.path)} (${formatCoords(f.donor.lat!, f.donor.lon!)})` : '—',
        formatDiff(f.timeDiffMs)
      ])
      const widths = header.map((h, i) => Math.max(...[h, ...tableRows.map((r) => r[i])].map((s) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 2 : 1), 0))))
      const line = (cols: string[]): string => cols.map((c, i) => pad(c, widths[i])).join('  ').trimEnd()
      console.log(line(header))
      for (const r of tableRows) console.log(line(r))
    } else {
      console.log('没有需要写入或复制的照片。')
    }

    const skippedDetail = (action: PlanAction): number => fixes.filter((f) => f.action === action).length
    if (writeCount === 0 && !copyMode) {
      console.log(
        `合计：可写入 0，跳过 ${fixes.length}（已有 GPS ${skippedDetail('skip-has-gps')}，超过时间上限 ${skippedDetail('skip-too-far')}，无拍摄时间 ${skippedDetail('skip-no-time')}）`
      )
      return
    }

    if (dryRun) {
      console.log(`dry-run：将写入 ${writeCount} 张，未修改任何文件。`)
      return
    }

    console.log('')
    const summary = await applyFixes(fixes, {
      mode: copyMode ? 'copy' : 'inplace',
      outputDir,
      backup: opts.backup === true,
      onResult: (r) => {
        const name = relativeToBase(r.fix.target)
        if (r.status === 'written') {
          console.log(`✔ 写入  ${name}  ${r.message}`)
        } else if (r.status === 'copied') {
          console.log(`→ 复制  ${name}  ${r.message}`)
        } else if (r.status === 'skipped') {
          console.log(`- 跳过  ${name}  ${r.message}`)
        } else {
          console.log(`✘ 失败  ${name}  ${r.message}`)
        }
      }
    })

    console.log('')
    const parts = [`写入 ${summary.written}`]
    if (copyMode) parts.push(`原样复制 ${summary.copied}`)
    if (summary.skipped > 0) parts.push(`跳过 ${summary.skipped}`)
    if (summary.failed > 0) parts.push(`失败 ${summary.failed}`)
    console.log(`完成：${parts.join('，')}`)
    if (copyMode) console.log(`输出目录：${outputDir}`)
    if (summary.failed > 0) process.exitCode = 1
  })

async function main(): Promise<void> {
  try {
    await program.parseAsync(process.argv)
  } catch (e) {
    console.error(`错误：${e instanceof Error ? e.message : String(e)}`)
    process.exitCode = 1
  } finally {
    await shutdownExifTool().catch(() => undefined)
  }
}

void main()
