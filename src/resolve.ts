import * as fs from 'node:fs'
import * as path from 'node:path'
import { glob } from 'tinyglobby'
import { isImageFile } from './extensions.js'

export interface InputFile {
  path: string
  baseDir: string
}

export interface CollectResult {
  files: InputFile[]
  warnings: string[]
}

function isHiddenName(name: string): boolean {
  // 跳过隐藏文件/目录（.git、.Trashes 等）与 macOS AppleDouble（._xxx）
  return name.startsWith('.')
}

export function walkImages(dir: string, recursive: boolean, out: string[] = []): string[] {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  entries.sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    if (isHiddenName(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (recursive) walkImages(full, recursive, out)
    } else if (entry.isFile() && isImageFile(entry.name)) {
      out.push(full)
    }
  }
  return out
}

/**
 * 把命令行里的文件 / 目录 / glob 展开成去重后的图片列表。
 * - 目录：递归扫描（可关闭），baseDir = 该目录
 * - 文件：baseDir = 所在目录
 * - glob：baseDir = 当前工作目录
 */
export async function collectInputs(
  patterns: string[],
  opts: { recursive?: boolean } = {}
): Promise<CollectResult> {
  const recursive = opts.recursive !== false
  const seen = new Map<string, InputFile>()
  const warnings: string[] = []

  const add = (filePath: string, baseDir: string): void => {
    const abs = path.resolve(filePath)
    if (!seen.has(abs)) seen.set(abs, { path: abs, baseDir: path.resolve(baseDir) })
  }

  for (const pattern of patterns) {
    const abs = path.resolve(pattern)
    let stat: fs.Stats | null = null
    try {
      stat = fs.statSync(abs)
    } catch {
      stat = null
    }

    if (stat?.isDirectory()) {
      for (const f of walkImages(abs, recursive)) add(f, abs)
      continue
    }
    if (stat?.isFile()) {
      if (isImageFile(abs)) add(abs, path.dirname(abs))
      else warnings.push(`不支持的格式，已忽略：${pattern}`)
      continue
    }

    // 当作 glob 处理
    let matches: string[] = []
    try {
      matches = await glob(pattern, {
        absolute: true,
        onlyFiles: true,
        expandDirectories: false,
        dot: false
      })
    } catch (e) {
      warnings.push(`无法解析路径 ${pattern}：${e instanceof Error ? e.message : String(e)}`)
      continue
    }
    const images = matches.filter((m) => isImageFile(m)).sort()
    if (images.length === 0) {
      warnings.push(`没有匹配到图片：${pattern}`)
      continue
    }
    for (const f of images) add(f, process.cwd())
  }

  const files = [...seen.values()].sort((a, b) => a.path.localeCompare(b.path))
  return { files, warnings }
}

/** 目标在输出目录中的相对路径（保持原本的目录结构） */
export function relativeToBase(file: InputFile): string {
  const rel = path.relative(file.baseDir, file.path)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return path.basename(file.path)
  return rel
}
