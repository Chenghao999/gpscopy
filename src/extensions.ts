import * as path from 'node:path'

/** Camera RAW formats */
export const RAW_EXTS: ReadonlySet<string> = new Set([
  '.arw', '.sr2', '.srf', // Sony
  '.cr2', '.cr3', '.crw', // Canon
  '.nef', '.nrw', // Nikon
  '.raf', // Fujifilm
  '.rw2', '.raw', // Panasonic / Leica
  '.rwl', // Leica
  '.orf', // Olympus / OM System
  '.pef', '.dng', // Pentax / generic
  '.srw', // Samsung
  '.3fr', '.fff', // Hasselblad
  '.iiq', // Phase One
  '.mos', '.mef', '.erf', '.mrw', '.dcr', '.kdc' // others
])

export const JPEG_EXTS: ReadonlySet<string> = new Set(['.jpg', '.jpeg'])

/** HEIF/HEIC/AVIF (e.g. iPhone .heic / Sony .hif) */
export const HEIF_EXTS: ReadonlySet<string> = new Set(['.heic', '.heif', '.hif', '.avif'])

export const OTHER_EXTS: ReadonlySet<string> = new Set(['.tif', '.tiff', '.png', '.webp'])

export const IMAGE_EXTS: ReadonlySet<string> = new Set([
  ...RAW_EXTS,
  ...JPEG_EXTS,
  ...HEIF_EXTS,
  ...OTHER_EXTS
])

export function isImageFile(filePath: string): boolean {
  return IMAGE_EXTS.has(path.extname(filePath).toLowerCase())
}

export function formatKind(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  if (RAW_EXTS.has(ext)) return 'RAW'
  if (JPEG_EXTS.has(ext)) return 'JPEG'
  if (HEIF_EXTS.has(ext)) return 'HEIF'
  return ext.replace('.', '').toUpperCase()
}
