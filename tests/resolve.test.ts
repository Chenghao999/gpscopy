import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { collectInputs, walkImages } from '../src/resolve.js'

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
  it('递归扫描支持的格式，跳过隐藏目录与非图片', () => {
    const root = tempTree()
    const files = walkImages(root, true).map((f) => path.relative(root, f))
    expect(files).toEqual([
      'jpeg/A.JPG',
      'jpeg/C.HIF',
      'jpeg/D.HEIC',
      'raw/A.ARW',
      'raw/B.arw',
      'sub/deep/F.CR3'
    ])
  })

  it('recursive=false 只扫描当前目录', () => {
    const root = tempTree()
    expect(walkImages(root, false)).toEqual([])
  })
})

describe('collectInputs', () => {
  it('目录输入的 baseDir 是该目录', async () => {
    const root = tempTree()
    const { files, warnings } = await collectInputs([root])
    expect(warnings).toEqual([])
    expect(files).toHaveLength(6)
    expect(files.every((f) => f.baseDir === root)).toBe(true)
  })

  it('文件输入保留文件名，不支持的文件给出警告', async () => {
    const root = tempTree()
    const { files, warnings } = await collectInputs([path.join(root, 'raw/A.ARW'), path.join(root, 'notes.txt')])
    expect(files.map((f) => path.basename(f.path))).toEqual(['A.ARW'])
    expect(files[0].baseDir).toBe(path.join(root, 'raw'))
    expect(warnings).toHaveLength(1)
  })

  it('重复路径只保留一次', async () => {
    const root = tempTree()
    const { files } = await collectInputs([root, path.join(root, 'raw/A.ARW')])
    expect(files).toHaveLength(6)
  })

  it('支持 glob 通配符（大小写文件名过滤）', async () => {
    const root = tempTree()
    const { files } = await collectInputs([`${root}/**/*.ARW`])
    expect(files.map((f) => path.basename(f.path))).toEqual(['A.ARW'])
  })

  it('不存在的路径给出警告', async () => {
    const { warnings } = await collectInputs(['/definitely/not/exist/gpscopy'])
    expect(warnings).toHaveLength(1)
  })
})
