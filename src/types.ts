export interface PhotoInfo {
  /** Absolute path */
  path: string
  /** Base directory of the absolute path (used to preserve structure with --output) */
  baseDir: string
  filename: string
  /** Shooting time (EXIF DateTimeOriginal / CreateDate), built from the EXIF wall time */
  takenAt: Date | null
  takenAtRaw: string | null
  /**
   * Real UTC instant of the shooting time: wall time converted with the EXIF OffsetTime zone offset.
   * null when the file carries no timezone offset of its own (only machine/GPS-inferred).
   */
  takenAtUtc: Date | null
  /** Existing GPSDateTime (GPS UTC time) read from the file, when present */
  gpsTimeUtc: Date | null
  /** Decimal degrees; negative for south latitude / west longitude */
  lat: number | null
  lon: number | null
  model: string | null
  /** Error message when reading failed */
  error?: string
}

export function hasGps(p: PhotoInfo): boolean {
  return p.lat !== null && p.lon !== null
}
