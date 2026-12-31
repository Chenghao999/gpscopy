import { exiftool } from 'exiftool-vendored'
import { t } from './i18n/index.js'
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
  /** Timezone offset parsed by exiftool-vendored (minutes, east positive) */
  tzoffsetMinutes?: number
  /** Whether the zone was merely inferred by exiftool (machine timezone / reverse GPS lookup), not stored in the file */
  inferredZone?: boolean
  rawValue?: string
  toDate?: () => Date
  toString: () => string
}

interface ParsedDate {
  /** Local Date built from the EXIF wall time (used for comparing clock-face times) */
  date: Date
  raw: string
  /** UTC instant computed from wall time + the timezone offset stored in the file; null when the zone is unknown */
  utc: Date | null
}

/** Parse an EXIF OffsetTime string ("+08:00", "-05:30", "Z") into minutes */
export function parseOffsetMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const tz = value.trim()
  if (tz === 'Z' || tz === 'z') return 0
  const m = tz.match(/^([+-])(\d{2}):?(\d{2})$/)
  if (!m) return null
  const n = Number(m[2]) * 60 + Number(m[3])
  return m[1] === '-' ? -n : n
}

function parseDate(value: unknown, offsetHint: unknown = null): ParsedDate | null {
  if (value === null || value === undefined || value === '') return null
  const hintMinutes = parseOffsetMinutes(offsetHint)

  const buildUtc = (
    y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number,
    offsetMinutes: number | null
  ): Date | null => {
    if (offsetMinutes === null) return null
    return new Date(Date.UTC(y, mo - 1, d, h, mi, s, ms) - offsetMinutes * 60_000)
  }

  // exiftool-vendored parses dates into ExifDateTime.
  // Note: for photos with GPS it may infer the shooting-location timezone, and for photos
  // without GPS it uses the machine timezone; comparing toDate() directly would therefore
  // compare wall times across different timezones. We build a local Date from the EXIF wall
  // time so only the clock-face time is compared.
  if (typeof value === 'object') {
    const v = value as RawDate
    if (typeof v.year === 'number' && typeof v.month === 'number' && typeof v.day === 'number') {
      const h = v.hour ?? 0
      const mi = v.minute ?? 0
      const s = v.second ?? 0
      const ms = v.millisecond ?? 0
      const d = new Date(v.year, v.month - 1, v.day, h, mi, s, ms)
      if (isNaN(d.getTime())) return null
      // Timezone stored in the file: prefer a non-inferred offset on ExifDateTime, else the OffsetTime tags
      const explicitOffset =
        typeof v.tzoffsetMinutes === 'number' &&
        Number.isFinite(v.tzoffsetMinutes) &&
        v.inferredZone !== true
          ? v.tzoffsetMinutes
          : null
      const utc = buildUtc(v.year, v.month, v.day, h, mi, s, ms, explicitOffset ?? hintMinutes)
      return { date: d, raw: v.rawValue ?? String(value), utc }
    }
    if (typeof v.toDate === 'function') {
      const d = v.toDate()
      if (!isNaN(d.getTime())) return { date: d, raw: v.rawValue ?? String(value), utc: null }
      return null
    }
  }
  if (typeof value === 'string') {
    // "2026:12:20 16:44:49.123+08:00" or "2026:12:20 16:44:49"
    const m = value.match(
      /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?/
    )
    if (m) {
      const ms = m[7] ? Number(m[7].slice(0, 3).padEnd(3, '0')) : 0
      const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], ms)
      if (!isNaN(d.getTime())) {
        const offset = m[8] ? parseOffsetMinutes(m[8]) : hintMinutes
        const utc = buildUtc(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6], ms, offset)
        return { date: d, raw: value, utc }
      }
    }
    const d = new Date(value)
    if (!isNaN(d.getTime())) return { date: d, raw: value, utc: null }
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
  // Without a Ref, treat the value as exiftool's signed decimal degrees
  return value
}

export async function readPhoto(filePath: string, baseDir: string): Promise<PhotoInfo> {
  const filename = filePath.split(/[\\/]/).pop() ?? filePath
  try {
    const tags = await exiftool.read(filePath, ['-api', 'LargeFileSupport=1'])
    // GPS coordinates: EXIF GPS IFD takes precedence; when EXIF GPS is missing,
    // exiftool-vendored surfaces XMP GPS tags (XMP-exif:GPSLatitude/GPSLongitude)
    // under the same names, with S/W negative values and refs, so this also covers
    // tools that only write GPS into XMP.
    const lat = signedCoord(tags.GPSLatitude, tags.GPSLatitudeRef, 'S')
    const lon = signedCoord(tags.GPSLongitude, tags.GPSLongitudeRef, 'W')

    const dateValue =
      tags.DateTimeOriginal ?? tags.CreateDate ?? tags.SubSecDateTimeOriginal
    const offsetHint =
      tags.OffsetTimeOriginal ?? tags.OffsetTime ?? tags.OffsetTimeDigitized
    const parsed = parseDate(dateValue, offsetHint)

    let gpsTimeUtc: Date | null = null
    const gpsTimeValue = tags.GPSDateTime
    if (
      gpsTimeValue &&
      typeof gpsTimeValue === 'object' &&
      typeof (gpsTimeValue as RawDate).toDate === 'function'
    ) {
      const d = (gpsTimeValue as RawDate).toDate!()
      if (!isNaN(d.getTime())) gpsTimeUtc = d
    }

    return {
      path: filePath,
      baseDir,
      filename,
      takenAt: parsed?.date ?? null,
      takenAtRaw: parsed?.raw ?? null,
      takenAtUtc: parsed?.utc ?? null,
      gpsTimeUtc,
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
      takenAtUtc: null,
      gpsTimeUtc: null,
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
  /** Exact GPS tags and values written (used for the operation journal) */
  written?: Record<string, string | number>
}

export interface GpsWriteOptions {
  /**
   * UTC instant written to the GPS standard time tags (GPSDateStamp / GPSTimeStamp → GPSDateTime).
   * When null/omitted, only coordinates and the GPS status tags are written.
   */
  utcTime?: Date | null
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * Write GPS coordinates into a photo file (in place, no _original backup; the caller handles backups).
 * Also writes GPSStatus / GPSMeasureMode / GPSDifferential in the same format as camera-native files,
 * and GPSTimeStamp / GPSDateStamp when utcTime is provided.
 * The file is re-read afterwards to verify the write.
 */
export async function writeGps(
  filePath: string,
  lat: number,
  lon: number,
  opts: GpsWriteOptions = {}
): Promise<WriteResult> {
  const utc = opts.utcTime ?? null
  const hasTime = utc !== null && Number.isFinite(utc.getTime())
  // GPSTimeStamp only has whole seconds (same as camera-native files), so drop milliseconds
  const gpsSecond = hasTime ? Math.floor(utc.getTime() / 1000) * 1000 : null

  const tags: Record<string, string | number> = {
    // Pass signed decimal degrees to exiftool (negative for S/W); exiftool writes the Ref
    // automatically. Do not pass a positive value with Ref=S: exiftool would flip the Ref back to N.
    GPSLatitude: lat,
    GPSLongitude: lon,
    GPSVersionID: '2.3.0.0',
    GPSMapDatum: 'WGS-84',
    GPSStatus: 'Measurement Active',
    GPSMeasureMode: '2-Dimensional Measurement',
    GPSDifferential: 'No Correction'
  }
  if (gpsSecond !== null) {
    const time = new Date(gpsSecond)
    tags.GPSTimeStamp = `${pad2(time.getUTCHours())}:${pad2(time.getUTCMinutes())}:${pad2(time.getUTCSeconds())}`
    tags.GPSDateStamp = `${time.getUTCFullYear()}:${pad2(time.getUTCMonth() + 1)}:${pad2(time.getUTCDate())}`
  }

  // Exact tags/values written, including the refs derived from the signed coordinates
  const written: Record<string, string | number> = {
    GPSLatitude: lat,
    GPSLongitude: lon,
    GPSLatitudeRef: lat < 0 ? 'S' : 'N',
    GPSLongitudeRef: lon < 0 ? 'W' : 'E',
    ...tags
  }

  try {
    await exiftool.write(filePath, tags, ['-overwrite_original'])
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
      error: t('exif.verifyCoordsFailed', {
        lat: check.lat!,
        lon: check.lon!,
        wantLat: lat,
        wantLon: lon
      })
    }
  }

  if (gpsSecond !== null) {
    const tagsBack = await exiftool.read(filePath, ['-api', 'LargeFileSupport=1'])
    const rawGpsTime = tagsBack.GPSDateTime
    const gpsDate =
      rawGpsTime && typeof rawGpsTime === 'object' && typeof (rawGpsTime as RawDate).toDate === 'function'
        ? (rawGpsTime as RawDate).toDate!()
        : null
    if (gpsDate === null || Math.abs(gpsDate.getTime() - gpsSecond) > 1000) {
      return {
        ok: false,
        error: t('exif.verifyTimeFailed', {
          got: gpsDate ? gpsDate.toISOString() : t('exif.emptyValue'),
          want: new Date(gpsSecond).toISOString()
        })
      }
    }
  }
  return { ok: true, written }
}

/**
 * Remove the whole EXIF GPS IFD from a photo file (used by rollback to undo a
 * write that added GPS to a photo which previously had none).
 */
export async function removeGps(filePath: string): Promise<WriteResult> {
  try {
    await exiftool.write(filePath, {}, ['-gps:all=', '-overwrite_original'])
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  const check = await readPhoto(filePath, '')
  if (check.lat !== null || check.lon !== null) {
    return { ok: false, error: t('exif.verifyRemoveFailed') }
  }
  return { ok: true }
}

export async function shutdownExifTool(): Promise<void> {
  await exiftool.end()
}
