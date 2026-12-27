export interface PhotoInfo {
  /** 绝对路径 */
  path: string
  /** 绝对路径的基准目录（用于 --output 时保持目录结构） */
  baseDir: string
  filename: string
  /** 拍摄时间（EXIF DateTimeOriginal / CreateDate） */
  takenAt: Date | null
  takenAtRaw: string | null
  /** 十进制度，南纬/西经为负 */
  lat: number | null
  lon: number | null
  model: string | null
  /** 读取失败时的错误信息 */
  error?: string
}

export function hasGps(p: PhotoInfo): boolean {
  return p.lat !== null && p.lon !== null
}
