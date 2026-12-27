import { exiftool } from 'exiftool-vendored'
import { PhotoInfo } from './types.js'

const READ_CONCURRENCY = 8

interface RawDate {
  year?: number
  month?: number
  day?: number
  hour?: number
  minute?: number
  second?: number
  millisecond?: number
  rawValue?: string
  toDate?: () => Date
  toString: () => string
}

function parseDate(value: unknown): { date: Date; raw: string } | null {
  if (value === null || value === undefined || value === '') return null
  // exiftool-vendored 会把日期解析成 ExifDateTime。
  // 注意：带 GPS 的照片它可能推断出拍摄地时区，没有 GPS 的则用本机时区，
  // 直接比较 toDate() 会把不同时区的"墙上时间"算错。这里统一按 EXIF 里
  // 记录的墙上时间构造本地 Date，只比较钟面时间。
  if (typeof value === 'object') {
    const v = value as RawDate
    if (typeof v.year === 'number' && typeof v.month === 'number' && typeof v.day === 'number') {
      const d = new Date(
        v.year,
        v.month - 1,
        v.day,
        v.hour ?? 0,
        v.minute ?? 0,
        v.second ?? 0,
        v.millisecond ?? 0
      )
      if (!isNaN(d.getTime())) return { date: d, raw: v.rawValue ?? String(value) }
      return null
    }
    if (typeof v.toDate === 'function') {
      const d = v.toDate()
      if (!isNaN(d.getTime())) return { date: d, raw: v.rawValue ?? String(value) }
      return null
    }
  }
  if (typeof value === 'string') {
    // "2026:12:20 16:44:49" → 本地时间
    const m = value.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/)
    if (m) {
      const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
      if (!isNaN(d.getTime())) return { date: d, raw: value }
    }
    const d = new Date(value)
    if (!isNaN(d.getTime())) return { date: d, raw: value }
  }
  return null
}

function signedCoord(
  value: unknown,
  ref: unknown,
  negativeRef: string
): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (typeof ref === 'string' && ref.trim().toUpperCase().startsWith(negativeRef)) {
    return -Math.abs(value)
  }
  if (typeof ref === 'string' && ref.trim() !== '') {
    return Math.abs(value)
  }
  // 没有 Ref 时按 exiftool 的带符号十进制度处理
  return value
}

export async function readPhoto(filePath: string, baseDir: string): Promise<PhotoInfo> {
  const filename = filePath.split(/[\\/]/).pop() ?? filePath
  try {
    const tags = await exiftool.read(filePath, ['-api', 'LargeFileSupport=1'])
    const lat = signedCoord(tags.GPSLatitude, tags.GPSLatitudeRef, 'S')
    const lon = signedCoord(tags.GPSLongitude, tags.GPSLongitudeRef, 'W')

    const dateValue =
      tags.DateTimeOriginal ?? tags.CreateDate ?? tags.SubSecDateTimeOriginal
    const parsed = parseDate(dateValue)

    return {
      path: filePath,
      baseDir,
      filename,
      takenAt: parsed?.date ?? null,
      takenAtRaw: parsed?.raw ?? null,
      lat,
      lon,
      model: typeof tags.Model === 'string' ? tags.Model.trim() : null
    }
  } catch (e) {
    return {
      path: filePath,
      baseDir,
      filename,
      takenAt: null,
      takenAtRaw: null,
      lat: null,
      lon: null,
      model: null,
      error: e instanceof Error ? e.message : String(e)
    }
  }
}

export async function readPhotos(
  files: { path: string; baseDir: string }[]
): Promise<PhotoInfo[]> {
  const results: PhotoInfo[] = new Array(files.length)
  let next = 0
  async function worker(): Promise<void> {
    while (next < files.length) {
      const i = next++
      results[i] = await readPhoto(files[i].path, files[i].baseDir)
    }
  }
  const workers = Array.from({ length: Math.min(READ_CONCURRENCY, files.length) }, () => worker())
  await Promise.all(workers)
  return results
}

export interface WriteResult {
  ok: boolean
  error?: string
}

/**
 * 把 GPS 坐标写入照片文件（原地修改，不保留 _original 备份，备份由调用方处理）。
 * 返回后会重新读取校验。
 */
export async function writeGps(filePath: string, lat: number, lon: number): Promise<WriteResult> {
  try {
    await exiftool.write(
      filePath,
      {
        // 传给 exiftool 的是带符号十进制度（南纬/西经为负），exiftool 会自动写 Ref；
        // 不要自己传正数 + Ref=S，exiftool 会按正数把 Ref 改回 N。
        GPSLatitude: lat,
        GPSLongitude: lon,
        GPSVersionID: '2.3.0.0',
        GPSMapDatum: 'WGS-84'
      },
      ['-overwrite_original']
    )
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  const check = await readPhoto(filePath, '')
  if (
    check.lat === null ||
    check.lon === null ||
    Math.abs(check.lat - lat) > 1e-5 ||
    Math.abs(check.lon - lon) > 1e-5
  ) {
    return {
      ok: false,
      error: `写入后校验失败：读到 ${check.lat}, ${check.lon}，期望 ${lat}, ${lon}`
    }
  }
  return { ok: true }
}

export async function shutdownExifTool(): Promise<void> {
  await exiftool.end()
}
