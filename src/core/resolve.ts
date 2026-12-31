import * as fs from 'node:fs'
import * as path from 'node:path'
import { glob } from 'tinyglobby'
import { isImageFile } from './extensions.js'
import { t } from '../i18n/index.js'

export interface InputFile {
  path: string
  baseDir: string
}

export interface CollectResult {
  files: InputFile[]
  warnings: string[]
}

function isHiddenName(name: string): boolean {
  // Skip hidden files/directories (.git, .Trashes, ...) and macOS AppleDouble (._xxx)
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
 * Expand command-line files / directories / globs into a deduplicated image list.
 * - Directory: recursive scan (can be disabled); baseDir = that directory
 * - File: baseDir = its parent directory
 * - Glob: baseDir = current working directory
 */
/**
 * Split a glob pattern into the longest leading directory that literally exists on disk
 * and the remaining pattern. This keeps folders whose names contain glob metacharacters
 * (e.g. "photos [2026] (a) & b/*.ARW", or CJK/space/unicode names) working, because the
 * literal part is never interpreted by the glob engine.
 */
export function splitExistingDirPrefix(globPattern: string): { baseDir: string; rest: string } {
  let prefix = ''
  for (let i = 0; i < globPattern.length; i++) {
    if (globPattern[i] !== '/') continue
    const candidate = globPattern.slice(0, i)
    if (candidate === '') continue
    // Skip a bare Windows drive root like "C:"; deeper boundaries will be checked
    if (/^[A-Za-z]:$/.test(candidate)) continue
    try {
      if (fs.statSync(candidate).isDirectory()) {
        prefix = candidate
        continue
      }
    } catch {
      // not an existing directory: the glob pattern starts before this segment
    }
    break
  }
  if (prefix === '') return { baseDir: process.cwd(), rest: globPattern }
  return { baseDir: path.resolve(prefix), rest: globPattern.slice(prefix.length + 1) }
}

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
      else warnings.push(t('resolve.warnUnsupported', { path: pattern }))
      continue
    }

    // Treat as a glob. tinyglobby expects forward slashes in patterns, which matters
    // on Windows where users type backslash paths (e.g. "D:\Photos\donors\*.ARW").
    const globPattern = pattern.replace(/\\/g, '/')
    const { baseDir: globBase, rest: globRest } = splitExistingDirPrefix(globPattern)
    let matches: string[] = []
    try {
      matches = await glob(globRest, {
        cwd: globBase,
        absolute: true,
        onlyFiles: true,
        expandDirectories: false,
        dot: false
      })
    } catch (e) {
      warnings.push(
        t('resolve.warnBadPattern', {
          path: pattern,
          error: e instanceof Error ? e.message : String(e)
        })
      )
      continue
    }
    const images = matches.filter((m) => isImageFile(m)).sort()
    if (images.length === 0) {
      warnings.push(t('resolve.warnNoMatch', { path: pattern }))
      continue
    }
    for (const f of images) add(f, process.cwd())
  }

  const files = [...seen.values()].sort((a, b) => a.path.localeCompare(b.path))
  return { files, warnings }
}

/** Relative path of a target under the output directory (keeps the original directory structure) */
export function relativeToBase(file: InputFile): string {
  const rel = path.relative(file.baseDir, file.path)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return path.basename(file.path)
  return rel
}
