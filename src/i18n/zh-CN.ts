import type { MessageKey } from './en.js'

/**
 * 简体中文翻译目录（与 en.ts 的键一一对应，缺键会在编译期报错）。
 */
export const zhCN: Record<MessageKey, string> = {
  // common
  'common.warning': '警告：{message}',
  'common.error': '错误：{message}',
  'common.readFailed': '读取失败：{error}',
  'common.noGps': '无 GPS',
  'common.none': '—',
  'common.skipped': '跳过',

  // cli / language
  'cli.unsupportedLocale': '不支持的语言：{value}（可用：{available}）',
  'cli.noImagesFound': '没有找到图片。',

  // show
  'show.commandDescription': '显示照片的 GPS 坐标和拍摄时间',

  // scan
  'scan.commandDescription': '扫描目录，列出哪些照片有 GPS、哪些没有',
  'scan.summary': '扫描 {total} 张照片：有 GPS {withGps}，无 GPS {noGps}，读取失败 {failed}',
  'scan.withoutGps': '无 GPS：',
  'scan.withGps': '有 GPS：',
  'scan.failed': '读取失败：',
  'scan.failedItem': '  {path}：{error}',

  // apply command
  'apply.commandDescription':
    '把供体的 GPS 坐标写入目标照片（默认原地写入；加 --output 则复制到输出目录再写）',
  'apply.warnReadFailed': '警告：读取失败 {path}：{error}',
  'apply.errNeedTarget': '请指定目标照片（文件/目录/通配符），并可用 --from 指定供体',
  'apply.errFromWithoutTarget':
    '只给了 --from 供体，请再指定目标照片；或加 --nearest 把同一批路径当作目标与供体',
  'apply.errNoTargets': '没有找到目标照片',
  'apply.errNoDonorFrom': '没有从 --from 找到照片：{path}',
  'apply.errNoDonorWithGpsNearest': '--from 里没有带 GPS 的照片，无法就近匹配',
  'apply.errNoDonorWithGpsAuto':
    '目标里没有带 GPS 的照片，无法就近匹配；请用 --from 指定供体',
  'apply.errNeedFromOrNearest':
    '单供体模式需要 --from 指定一张带 GPS 的照片（或用 --nearest）',
  'apply.errDonorNoGps': '供体照片没有 GPS 坐标',
  'apply.errMultipleDonors':
    '供体里有 {count} 张带 GPS 的照片，请只指定一张，或加 --nearest 按时间就近匹配',
  'apply.errBadMaxDiff': '无法解析 --max-diff：{value}（示例：30m、2h、1d；0 表示不限制）',
  'apply.donorLabel': '供体：{path}  {coords}  {time}  {model}',
  'apply.nearestWithLimit': '就近匹配：{count} 张供体，最大时间差 {limit}',
  'apply.nearestNoLimit': '就近匹配：{count} 张供体，不限时间差',
  'apply.table.action': '动作',
  'apply.table.target': '目标',
  'apply.table.time': '拍摄时间',
  'apply.table.donor': '供体',
  'apply.table.diff': '时间差',
  'apply.action.writeCopy': '写入副本',
  'apply.action.copyAsIs': '原样复制',
  'apply.action.write': '写入',
  'apply.action.skipHasGps': '跳过（已有 GPS）',
  'apply.action.skipTooFar': '跳过（超过时间上限）',
  'apply.action.skipNoTime': '跳过（无拍摄时间）',
  'apply.nothingToDo': '没有需要写入或复制的照片。',
  'apply.summarySkipped':
    '合计：可写入 {write}，跳过 {skip}（已有 GPS {hasGps}，超过时间上限 {tooFar}，无拍摄时间 {noTime}）',
  'apply.dryRun': 'dry-run：将写入 {count} 张，未修改任何文件。',
  'apply.lineWritten': '✔ 写入  {name}  {message}',
  'apply.lineCopied': '→ 复制  {name}  {message}',
  'apply.lineSkipped': '- 跳过  {name}  {message}',
  'apply.lineFailed': '✘ 失败  {name}  {message}',
  'apply.done': '完成：{parts}',
  'apply.doneWritten': '写入 {count}',
  'apply.doneCopied': '原样复制 {count}',
  'apply.doneSkipped': '跳过 {count}',
  'apply.doneFailed': '失败 {count}',
  'apply.partSeparator': '，',
  'apply.outputDir': '输出目录：{dir}',

  // apply.ts result messages
  'apply.msgWritten': '写入 {coords}',
  'apply.msgWrittenNoTime': '写入 {coords}（供体无拍摄时间）',
  'apply.msgCopiedHasGps': '原样复制（已有 GPS）',
  'apply.msgCopiedNote': '原样复制（{note}）',
  'apply.msgWrittenCopy': '写入副本 {coords} → {dest}',
  'apply.errBackupExists': '备份文件已存在：{path}',
  'apply.errBackupFailed': '创建备份失败：{error}',
  'apply.errWriteFailed': '写入失败',
  'apply.errCopyModeNoOutput': '复制模式缺少输出目录',
  'apply.errOutputExists': '输出文件已存在：{path}',
  'apply.errCopyFailed': '复制失败：{error}',
  'apply.errWriteCopyFailed': '{error}（副本位于 {dest}）',

  // match.ts
  'match.errNoValidDonor': '缺少有效的供体照片（供体必须带 GPS 坐标）',
  'match.errNearestNeedsDonor': '就近模式需要至少一张带 GPS 的供体照片',
  'match.noteHasGps': '已有 GPS',
  'match.noteDonorNoTime': '供体没有拍摄时间',
  'match.noteTargetNoTime': '目标没有拍摄时间，无法按时间匹配',
  'match.noteCannotComputeDiff': '无法计算时间差',
  'match.noteTooFar': '最近供体相差超过上限',

  // resolve.ts warnings
  'resolve.warnUnsupported': '不支持的格式，已忽略：{path}',
  'resolve.warnBadPattern': '无法解析路径 {path}：{error}',
  'resolve.warnNoMatch': '没有匹配到图片：{path}',

  // format.ts durations
  'format.seconds': '{seconds}秒',
  'format.minutes': '{minutes}分{seconds}秒',
  'format.hours': '{hours}小时{minutes}分',
  'format.days': '{days}天{hours}小时',

  // exif.ts
  'exif.verifyCoordsFailed':
    '写入后校验失败：读到 {lat}, {lon}，期望 {wantLat}, {wantLon}',
  'exif.verifyTimeFailed': '写入后校验失败：GPSDateTime 读到 {got}，期望 {want}',
  'exif.verifyRemoveFailed': '写入后校验失败：GPS 标签仍然存在',
  'exif.emptyValue': '空',

  // journal in apply
  'apply.logSaved': '日志：{path}',
  'apply.warnJournalFailed': '警告：写入日志失败：{error}',

  // log command
  'log.commandDescription': '查看最近的操作日志（哪张照片的 GPS 写给了哪些照片）',
  'log.title': '日志：{path} — 显示最近 {shown} 条，共 {total} 条',
  'log.empty': '日志为空：{path}',
  'log.disabled': '日志已禁用（GPSCOPY_LOG=off）。',
  'log.errBadLimit': '无效的 --limit：{value}',
  'log.entryLine': '{time}  [{runId}]  {mode}  {donor} → {target}  ({coords})',
  'log.entryTags': '  标签：{tags}',

  // rollback command
  'rollback.commandDescription': '根据操作日志回滚之前某次 apply',
  'rollback.noEntries': '日志为空：{path}',
  'rollback.runNotFound': '日志中没有运行 {runId} 的记录。',
  'rollback.header': '回滚运行 {runId}（{count} 条记录）',
  'rollback.dryRunSummary': 'dry-run：将处理 {count} 个文件，未修改任何文件。',
  'rollback.done': '完成：恢复 {restored}，移除 GPS {removed}，跳过 {skipped}，失败 {failed}',
  'rollback.lineRestoreBackup': '✔ 从备份恢复  {target}  ← {backup}',
  'rollback.lineRestorePrevious': '✔ 恢复原 GPS  {target}  ({coords})',
  'rollback.lineRemove': '✔ 移除 GPS  {target}',
  'rollback.dryRestoreBackup': '→ 将恢复  {target}  ← 备份 {backup}',
  'rollback.dryRestorePrevious': '→ 将恢复原 GPS  {target}  ({coords})',
  'rollback.dryRemove': '→ 将移除 GPS  {target}',
  'rollback.lineSkippedChanged': '- 跳过  {target}  坐标自记录后已变化',
  'rollback.lineSkippedMissing': '- 跳过  {target}  文件不存在',
  'rollback.lineFailed': '✘ 失败  {target}  {error}'
}
