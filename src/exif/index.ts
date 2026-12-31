import { exiftool } from 'exiftool-vendored'

export { parseOffsetMinutes, readPhoto, readPhotos } from './read.js'
export { writeGps, removeGps } from './write.js'
export type { WriteResult, GpsWriteOptions } from './write.js'

/** Shut down the shared ExifTool process (call once when the program exits). */
export async function shutdownExifTool(): Promise<void> {
  await exiftool.end()
}
