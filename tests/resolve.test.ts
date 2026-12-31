import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { collectInputs, splitExistingDirPrefix, walkImages } from '../src/core/resolve.js'

const temps: string[] = []

function tempTree(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gpscopy-resolve-'))
  temps.push(root)
  const put = (rel: string): void => {
    const full = path.join(root, rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, 'x')
  }
  put('raw/A.ARW')
  put('raw/B.arw')
  put('jpeg/A.JPG')
  put('jpeg/C.HIF')
  put('jpeg/D.HEIC')
  put('notes.txt')
  put('.hidden/E.ARW')
  put('sub/deep/F.CR3')
  return root
}

afterEach(() => {
  for (const t of temps.splice(0)) fs.rmSync(t, { recursive: true, force: true })
})

describe('walkImages', () => {
  it('recursively scans supported formats and skips hidden directories and non-images', () => {
    const root = tempTree()
    const files = walkImages(root, true).map((f) => path.relative(root, f).split(path.sep).join('/'))
    expect(files).toEqual([
      'jpeg/A.JPG',
      'jpeg/C.HIF',
      'jpeg/D.HEIC',
      'raw/A.ARW',
      'raw/B.arw',
      'sub/deep/F.CR3'
    ])
  })

  it('scans only the current directory when recursive=false', () => {
    const root = tempTree()
    expect(walkImages(root, false)).toEqual([])
  })
})

describe('collectInputs', () => {
  it('uses the directory as baseDir for directory input', async () => {
    const root = tempTree()
    const { files, warnings } = await collectInputs([root])
    expect(warnings).toEqual([])
    expect(files).toHaveLength(6)
    expect(files.every((f) => f.baseDir === root)).toBe(true)
  })

  it('keeps file input and warns about unsupported files', async () => {
    const root = tempTree()
    const { files, warnings } = await collectInputs([path.join(root, 'raw/A.ARW'), path.join(root, 'notes.txt')])
    expect(files.map((f) => path.basename(f.path))).toEqual(['A.ARW'])
    expect(files[0].baseDir).toBe(path.join(root, 'raw'))
    expect(warnings).toHaveLength(1)
  })

  it('deduplicates repeated paths', async () => {
    const root = tempTree()
    const { files } = await collectInputs([root, path.join(root, 'raw/A.ARW')])
    expect(files).toHaveLength(6)
  })

  it('supports glob patterns (with case-sensitive filename matching)', async () => {
    const root = tempTree()
    const rootPosix = root.split(path.sep).join('/')
    const { files } = await collectInputs([`${rootPosix}/**/*.ARW`])
    expect(files.map((f) => path.basename(f.path))).toEqual(['A.ARW'])
  })

  it('warns about paths that do not exist', async () => {
    const { warnings } = await collectInputs(['/definitely/not/exist/gpscopy'])
    expect(warnings).toHaveLength(1)
  })
})

describe('special characters in file and folder names', () => {
  const NARROW_NBSP = '\u202F'

  function specialTree(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gpscopy-special-'))
    temps.push(root)
    const dir = path.join(root, `照片 [2026] (test) & 空格${NARROW_NBSP}dir`)
    fs.mkdirSync(path.join(dir, 'sub'), { recursive: true })
    const put = (rel: string): void => {
      const full = path.join(dir, rel)
      fs.mkdirSync(path.dirname(full), { recursive: true })
      fs.writeFileSync(full, 'x')
    }
    put('A (1).ARW')
    put('B [x].ARW')
    put('C&D.JPG')
    put(`E${NARROW_NBSP}space.HIF`)
    put('照片 空格.JPG')
    put("F'quote$1;2.ARW")
    put('sub/G #hash.ARW')
    return dir
  }

  const expected = [
    'A (1).ARW',
    'B [x].ARW',
    'C&D.JPG',
    `E${NARROW_NBSP}space.HIF`,
    "F'quote$1;2.ARW",
    'G #hash.ARW',
    '照片 空格.JPG'
  ].sort()

  it('scans an existing directory whose name contains glob metacharacters, CJK, spaces and a narrow no-break space', async () => {
    const dir = specialTree()
    const { files, warnings } = await collectInputs([dir])
    expect(warnings).toEqual([])
    expect(files.map((f) => path.basename(f.path)).sort()).toEqual(expected)
  })

  it('expands a glob pattern under a directory whose name contains [ ] ( ) & and CJK', async () => {
    const dir = specialTree()
    const dirPosix = dir.split(path.sep).join('/')
    const { files, warnings } = await collectInputs([`${dirPosix}/*.ARW`])
    expect(warnings).toEqual([])
    expect(files.map((f) => path.basename(f.path)).sort()).toEqual([
      'A (1).ARW',
      'B [x].ARW',
      "F'quote$1;2.ARW"
    ])
  })

  it('expands a multi-segment glob under a special-character directory', async () => {
    const dir = specialTree()
    const dirPosix = dir.split(path.sep).join('/')
    const { files } = await collectInputs([`${dirPosix}/sub/*.ARW`])
    expect(files.map((f) => path.basename(f.path))).toEqual(['G #hash.ARW'])
  })

  it('matches literal files whose own name contains special characters directly', async () => {
    const dir = specialTree()
    for (const name of ['B [x].ARW', `E${NARROW_NBSP}space.HIF`, "F'quote$1;2.ARW", '照片 空格.JPG']) {
      const full = path.join(dir, name)
      const { files, warnings } = await collectInputs([full])
      expect(warnings, name).toEqual([])
      expect(files.map((f) => f.path), name).toEqual([full])
    }
  })

  it('splitExistingDirPrefix keeps the literal directory prefix out of the glob pattern', () => {
    const dir = specialTree()
    const dirPosix = dir.split(path.sep).join('/')
    expect(splitExistingDirPrefix(`${dirPosix}/*.ARW`)).toEqual({ baseDir: dir, rest: '*.ARW' })
    expect(splitExistingDirPrefix(`${dirPosix}/sub/*.ARW`)).toEqual({
      baseDir: path.join(dir, 'sub'),
      rest: '*.ARW'
    })
    expect(splitExistingDirPrefix('*.ARW')).toEqual({ baseDir: process.cwd(), rest: '*.ARW' })
  })
})
