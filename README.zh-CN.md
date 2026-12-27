# gpscopy

> [English](README.md) · 简体中文

跨平台照片 GPS 复制工具（Node.js CLI）：从一张带 GPS 的照片读取坐标，批量写入其他缺少 GPS 的照片。

解决的实际问题：拍摄时忘记打开手机定位，部分照片没有 GPS；事后用一张（或多张）有 GPS 的照片，把坐标批量补到其余照片的 EXIF 里。写入依赖 [ExifTool](https://exiftool.org/)（由 `exiftool-vendored` 自带，Windows / macOS / Linux 无需另外安装）。

## 安装

需要 Node.js >= 20。

```bash
pnpm install
pnpm build          # 编译到 dist/
pnpm link --global  # 之后可直接用 gpscopy 命令（或 node dist/cli.js ...）
```

开发时也可以直接 `pnpm dev -- <参数>`（tsx 运行）。

## 用法

### 1. 查看照片的 GPS / 拍摄时间

```bash
gpscopy show ./raw/A7V08402.ARW
gpscopy show ./20261220_牡丹阁
```

### 2. 扫描目录，看哪些照片有 GPS、哪些没有

```bash
gpscopy scan ./20261220_牡丹阁
gpscopy scan ./20261220_牡丹阁 --json   # 供脚本处理
gpscopy scan ./20261220_牡丹阁 --all    # 同时列出有 GPS 的照片
```

目录会递归扫描（`raw/`、`jpeg/` 子目录都会扫到）。

### 3. 批量复制 GPS

**单供体**：一张有 GPS 的照片 → 全部目标。先 `--dry-run` 预览：

```bash
gpscopy apply ./20261220_牡丹阁 --from ./20261220_牡丹阁/raw/A7V08402.ARW --dry-run
gpscopy apply ./20261220_牡丹阁 --from ./20261220_牡丹阁/raw/A7V08402.ARW
```

**就近匹配**：目录里有多个地点/多张带 GPS 的照片时，每张缺 GPS 的照片按拍摄时间取最近的一张供体（默认最大时间差 30 分钟）：

```bash
# 自动把目标中所有带 GPS 的照片当供体
gpscopy apply ./20261220_牡丹阁 --nearest --dry-run
gpscopy apply ./20261220_牡丹阁 --nearest

# 或指定供体来源（多张/目录/通配符）
gpscopy apply ./trip --from ./donors --nearest --max-diff 2h
```

**原地写 / 复制到新目录**：

```bash
# 原地写（默认）。--backup 先备份原文件为 <文件名>.orig
gpscopy apply ./20261220_牡丹阁 --nearest --backup

# 复制模式：原文件不动，结果按原目录结构输出到 --output
gpscopy apply ./20261220_牡丹阁 --nearest --output ./fixed
# → ./fixed/raw/A7V08371.ARW、./fixed/jpeg/A7V08371.JPG ...
```

### 常用选项

| 选项 | 说明 |
|---|---|
| `--from <路径>` | 供体：照片、目录或通配符（如 `"donors/*.ARW"`） |
| `--nearest` | 就近匹配模式；不给 `--from` 时自动用目标里有 GPS 的照片当供体 |
| `--max-diff <时长>` | 就近模式时间差上限，如 `30m`、`2h`、`1d`；`0` 表示不限制（默认 `30m`） |
| `--output <目录>` | 复制模式，保留相对目录结构，不修改原文件；输出文件已存在时报错不覆盖 |
| `--backup` | 原地模式写入前备份为 `<文件名>.orig` |
| `--overwrite` | 已有 GPS 的照片也覆盖写入（默认跳过） |
| `--dry-run` | 只打印计划，不改任何文件 |
| `--no-recursive` | 目录不递归子目录 |

## 支持格式

- **RAW**：Sony `.ARW`（Alpha 7 V / ILCE-7M5 实测）、`.SR2/.SRF`，Canon `.CR2/.CR3`，Nikon `.NEF/.NRW`，Fujifilm `.RAF`，Panasonic `.RW2`，Leica `.RWL`，Olympus/OM `.ORF`，Pentax `.PEF`，`.DNG` 等
- **JPEG**：`.jpg` / `.jpeg`
- **HEIF**：iPhone `.HEIC/.HEIF/.HIF`、`.AVIF`，以及 Sony 机内 `.HIF`
- **其他**：`.tif/.tiff/.png/.webp`

写入后会自动重新读取坐标校验；南纬/西经（负坐标）按 ExifTool 的带符号十进制度写入并正确设置 N/S/E/W。

## 安全说明

- 默认跳过已经有 GPS 的照片；`--dry-run` 可以预览全部写入计划（目标、供体、时间差）
- 原地模式建议加 `--backup`；复制模式不改原文件
- 复制模式按目录结构输出，不再像旧 PhotoMate 那样平铺覆盖同名文件
- 输出文件 / 备份文件已存在时会报错而不是覆盖
- 只复制经纬度（并写 `GPSVersionID 2.3.0.0`、`GPSMapDatum WGS-84`），不复制海拔

## 开发与测试

```bash
pnpm typecheck
pnpm test
pnpm build

# 可选：用真实 RAW 样片跑一遍写入校验（会先复制到临时目录）
GPSCOPY_TEST_ARW=/path/to/A7M5.ARW pnpm test
```

## 结构

```
src/
  cli.ts        命令：show / scan / apply
  exif.ts       EXIF 读取与写入（exiftool-vendored），写入后校验
  match.ts      单供体 / 就近匹配的写入计划
  apply.ts      原地写入（含备份）与复制模式
  resolve.ts    文件/目录/glob 展开与相对路径
  format.ts     坐标、时间、时长的格式化
  extensions.ts 支持的格式
tests/          vitest 单元测试 + 基于最小 JPEG 的端到端测试
```
