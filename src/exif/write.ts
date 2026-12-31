import { exiftool } from 'exiftool-vendored'
import { t } from '../i18n/index.js'
import { readPhoto } from './read.js'
import type { RawDate } from './read.js'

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
