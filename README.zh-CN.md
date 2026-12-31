# gpscopy

[![CI](https://github.com/Chenghao999/gpscopy/actions/workflows/ci.yml/badge.svg)](https://github.com/Chenghao999/gpscopy/actions/workflows/ci.yml)
[![Status: usable](https://img.shields.io/badge/status-usable-brightgreen.svg)](#状态)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg)](#支持格式)
[![GitHub stars](https://img.shields.io/github/stars/Chenghao999/gpscopy.svg)](https://github.com/Chenghao999/gpscopy/stargazers)

> [English](README.md) · 简体中文

跨平台照片 GPS 复制工具（Node.js CLI）：从一张带 GPS 的照片读取坐标，批量写入其他缺少 GPS 的照片。

解决的实际问题：拍摄时忘记打开手机定位，部分照片没有 GPS；事后用一张（或多张）有 GPS 的照片，把坐标批量补到其余照片的 EXIF 里。写入依赖 [ExifTool](https://exiftool.org/)（由 `exiftool-vendored` 自带，Windows / macOS / Linux 无需另外安装）。

## 状态

**可用 — 已验证。** 2026-12-31 用真实索尼 Alpha 7 V（ILCE-7M5）拍摄素材验证：共 162 张照片（81 对 ARW + HIF）。

- `scan` 正确识别 140 张有 GPS、22 张没有
- `apply --nearest` 为这 22 张补全 GPS，0 失败；写入的 GPS 块与相机原生文件一致，包括按每张照片自身拍摄时间换算的 `GPSTimeStamp` / `GPSDateStamp`（`GPSDateTime`）
- `exiftool -validate` 校验结果与未改动的原相机文件一致；内嵌预览图 / 缩略图不变
- `gpscopy log` 正常显示记录；`gpscopy rollback` 把新增的 22 个 GPS 块全部移除（0 失败），之后再次 `apply` 也正常；拍摄时间等其他元数据保持不变
- macOS 本机实测通过；Linux / Windows 由 CI 覆盖（Node 22 & 24：typecheck、含真实 ExifTool 读写的测试、构建、CLI 冒烟）

## 截图

扫描目录并预览就近匹配计划（`--dry-run`）：

![gpscopy 扫描与 dry-run](docs/screenshots/demo-scan-apply.png)

把 GPS 写入缺少 GPS 的照片（`--nearest --backup`）：

![gpscopy 写入](docs/screenshots/demo-apply.png)

中文命令行输出（`--lang zh-CN`）：

![gpscopy 中文输出](docs/screenshots/demo-zh.png)

## 安装

需要 Node.js >= 22.13（pnpm 11 要求 Node.js 22.13+）。

```bash
pnpm install
pnpm build          # 编译到 dist/
pnpm link --global  # 之后可直接用 gpscopy 命令（或 node dist/cli.js ...）
```

建议使用 pnpm 11（`npm install -g pnpm@11`）。开发时也可以直接 `pnpm dev -- <参数>`（tsx 运行）。

### Windows 使用说明

需要 Node.js 22.13+ 和 PowerShell（或 Windows Terminal / cmd）。如果没有 pnpm 11，先运行 `npm install -g pnpm@11`。

```powershell
pnpm install
pnpm build

# 不 link，直接用 node 运行（PowerShell 和 cmd 都可用）
node .\dist\cli.js scan "D:\Photos\20261220_北郊机场"
node .\dist\cli.js apply "D:\Photos\20261220_北郊机场" --nearest --dry-run

# 或者全局 link 后直接使用 gpscopy 命令
pnpm link --global
gpscopy apply "D:\Photos\20261220_北郊机场" --nearest --backup
```

注意：

- 路径包含空格或中文字符时用双引号括起来。
- 通配符也用双引号，例如 `--from "donors/*.ARW"`；glob 由 gpscopy 自己展开，PowerShell / cmd 不需要展开。
- ExifTool 由 `exiftool-vendored` 自带，无需另外安装。首次运行时若 SmartScreen / 杀毒软件弹窗，请允许自带的 `exiftool.exe`。
- 如果 `pnpm link --global` 后 PowerShell 找不到 `gpscopy`，执行一次 `pnpm setup` 并重新打开终端。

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
| `--lang <语言>` | 输出语言：`en`（默认）或 `zh-CN` |
| `--log <文件>` | 操作日志文件（默认 `~/.gpscopy/journal.jsonl`；环境变量 `GPSCOPY_LOG`，设为 `off` 可关闭） |

### 文件名含特殊字符

支持文件名 / 目录名包含空格、中文、emoji、窄空格（U+202F），以及对 shell / glob 有特殊含义的字符（`[ ] ( ) & $ ; # '`）：

- 已存在的文件或目录路径始终按字面路径使用，不会被当作通配符解析
- 通配符模式会先把「磁盘上实际存在的最长目录前缀」按字面解析，只把剩余部分交给 glob 引擎——例如 `gpscopy apply "照片 [2026] (客户) & 备份/*.ARW" --nearest` 可以正常工作
- 以 `-` 开头的路径须放在 `--` 之后：`gpscopy scan -- "-weird-name.JPG"`

### 输出语言

命令行输出和文档以英文为主，内置简体中文翻译目录：

```bash
gpscopy scan ./20261220_牡丹阁 --lang zh-CN     # --lang 放在子命令前后都可以
GPSCOPY_LANG=zh-CN gpscopy scan ./20261220_牡丹阁
```

优先级：`--lang` > 环境变量 `GPSCOPY_LANG` > 英文。支持 `en`、`zh-CN`（`zh`、`zh_CN`、`en-US` 等标签会自动归一化）。不支持的语言会报错并以退出码 1 退出。

## 支持格式

- **RAW**：Sony `.ARW`（Alpha 7 V / ILCE-7M5 实测）、`.SR2/.SRF`，Canon `.CR2/.CR3`，Nikon `.NEF/.NRW`，Fujifilm `.RAF`，Panasonic `.RW2`，Leica `.RWL`，Olympus/OM `.ORF`，Pentax `.PEF`，`.DNG` 等
- **JPEG**：`.jpg` / `.jpeg`
- **HEIF**：iPhone `.HEIC/.HEIF/.HIF`、`.AVIF`，以及 Sony 机内 `.HIF`
- **其他**：`.tif/.tiff/.png/.webp`

写入后会自动重新读取坐标校验；南纬/西经（负坐标）按 ExifTool 的带符号十进制度写入并正确设置 N/S/E/W。

## 会写入哪些字段

坐标来自供体；GPS 时间与状态字段取自**目标照片自身**，让 GPS 块与相机原生拍出的文件一致：

| 标签 | 值 |
|---|---|
| `GPSLatitude` / `GPSLatitudeRef`、`GPSLongitude` / `GPSLongitudeRef` | 供体坐标（自动设置 N/S/E/W） |
| `GPSVersionID` | `2.3.0.0` |
| `GPSMapDatum` | `WGS-84` |
| `GPSTimeStamp` + `GPSDateStamp` → `GPSDateTime` | 目标自身拍摄时间（`DateTimeOriginal`）按文件里的 `OffsetTimeOriginal` / `OffsetTime` 换算成 UTC（整秒，与相机原生文件一致） |
| `GPSStatus` | `Measurement Active` |
| `GPSMeasureMode` | `2-Dimensional Measurement` |
| `GPSDifferential` | `No Correction` |

- 不复制海拔。
- 目标文件本身没有时区偏移（`OffsetTime*`）时不写 GPS 时间（不使用推断时区），坐标和状态字段照常写入。
- 其他元数据（`DateTimeOriginal`、`OffsetTime*`、`SubSecTime*`、`XMP`、MakerNotes、内嵌预览图）由 ExifTool 保留。

### 读取 GPS 与元数据

- 优先读取 EXIF GPS IFD；照片没有 EXIF GPS 时回退读取 XMP（`XMP-exif:GPSLatitude` / `GPSLongitude`，例如 Lightroom 等工具只写 XMP；南纬/西经为负值）。这类照片会被视为已有 GPS，默认跳过。
- 拍摄时间取自 EXIF `DateTimeOriginal` / `CreateDate`（不取 GPS 时间）；时区偏移取自 `OffsetTimeOriginal` / `OffsetTime` / `OffsetTimeDigitized`。
- 写入只更新 EXIF GPS 块，故意不写 XMP GPS——避免把同一坐标重复写到第二个位置，常见看图软件读取的都是 EXIF GPS；以后需要可以再加可选开关。

## 安全说明

- 默认跳过已经有 GPS 的照片；`--dry-run` 可以预览全部写入计划（目标、供体、时间差）
- 原地模式建议加 `--backup`；复制模式不改原文件
- 复制模式按目录结构输出，不再像旧 PhotoMate 那样平铺覆盖同名文件
- 输出文件 / 备份文件已存在时会报错而不是覆盖

## 操作日志与回滚

每写入一张照片，都会在本地 JSONL 操作日志中追加一条记录，方便追溯和回滚。一条记录 = 一张被写入的照片：

- `runId`、时间、模式（`inplace` / `copy`）
- 供体照片的路径、坐标、供体拍摄时间
- 被写入文件的路径（复制模式同时记录原始源路径）、以及使用 `--backup` 时的备份路径
- 写入前的 GPS 状态（原来有没有 GPS、原坐标和原 GPS 时间）
- 具体写入的 GPS 标签和值：`GPSLatitude`、`GPSLongitude`、`GPSLatitudeRef`、`GPSLongitudeRef`、`GPSVersionID`、`GPSMapDatum`、`GPSStatus`、`GPSMeasureMode`、`GPSDifferential`、`GPSTimeStamp`、`GPSDateStamp`

存储位置与保留策略：

- 默认文件：`~/.gpscopy/journal.jsonl` —— 可用 `--log <文件>` 或环境变量 `GPSCOPY_LOG` 覆盖（`GPSCOPY_LOG=off` 关闭日志）
- 只保留最近 **10,000 条记录**，更早的记录自动裁剪
- 日志只保存在本机：`.gitignore` 已忽略 `*.jsonl`、`*.log`、`.gpscopy/`、`logs/`，不会提交或上传到 GitHub

```bash
# 查看最近的操作日志（默认 20 条；--json 供脚本处理）
gpscopy log
gpscopy log --limit 50 --json

# 预览 / 回滚最近一次 apply（或指定 runId）
gpscopy rollback --dry-run
gpscopy rollback
gpscopy rollback --run 20261230-193000-a1b2
```

回滚按该次运行的记录倒序处理：

- 记录了 `.orig` 备份且文件仍在：从备份逐字节恢复原文件
- 否则如果照片原来就有 GPS：恢复原来的坐标和 GPS 时间
- 否则移除这次写入的 GPS 标签（`-gps:all=`）
- 如果文件当前坐标与日志记录不一致（之后被改过）：跳过该文件，不覆盖

## 开发与测试

```bash
pnpm typecheck
pnpm test
pnpm build

# 可选：用真实 RAW 样片跑一遍写入校验（会先复制到临时目录）
GPSCOPY_TEST_ARW=/path/to/A7M5.ARW pnpm test
```

## 结构

按功能模块划分 —— 每个模块只负责一件事并带 `index.ts` 出口，以后加命令、加格式、加操作都不需要动无关代码。

```
src/
  cli.ts                  命令行入口（语言解析、运行 program、退出时关闭 ExifTool）
  index.ts                公共编程 API（统一导出 core / exif / operations / i18n）
  version.ts              版本号常量
  commands/               每个 CLI 子命令一个文件（只做：解析参数 → 调模块 → 打印）
    program.ts            createProgram()：注册所有子命令与全局选项
    show.ts               show
    scan.ts               scan
    apply.ts              apply（计划预览 + 执行）
    log.ts                log（查看操作日志）
    rollback.ts           rollback（回滚某次运行）
    shared.ts             选项说明、displayPath、警告输出
  operations/             核心工作流，与 CLI 解耦
    match.ts              planFixes：单供体 / 就近匹配
    apply.ts              applyFixes：原地（含备份）与复制模式 + 写日志
    journal.ts            JSONL 操作日志（最近 10,000 条，仅本地）
    rollback.ts           rollbackRun：备份恢复 / 恢复原 GPS / 移除 GPS
    index.ts              统一导出
  exif/                   EXIF 层（exiftool-vendored）
    read.ts               readPhoto(s)：拍摄时间、UTC、GPS（EXIF 优先，回退 XMP）
    write.ts              writeGps / removeGps，写后重读校验
    index.ts              统一导出 + shutdownExifTool
  core/                   公共基础能力
    types.ts              PhotoInfo、hasGps
    extensions.ts         支持的图片格式
    resolve.ts            文件/目录/glob 收集，特殊字符路径安全处理
    format.ts             坐标、时间、时长格式化与解析
  i18n/                   国际化模块
    index.ts              语言解析、t() 占位符插值
    en.ts                 英文消息目录（默认）
    zh-CN.ts              简体中文翻译目录
tests/                    vitest 单元测试 + 基于最小 JPEG 的端到端测试
```

同一套模块也可通过包入口在 Node 代码里直接引用（`import { readPhoto, planFixes, applyFixes, rollbackRun, Journal } from 'gpscopy'`），以后包 Tauri 图形界面时只需做一层薄壳。

## 许可协议（License）

[GNU General Public License v3.0（GPL-3.0，GNU 通用公共许可协议第 3 版）](LICENSE)

Copyright (C) 2026 gpscopy。

本程序是自由软件：你可以依据自由软件基金会发布的 GNU 通用公共许可协议第 3 版的条款重新分发和/或修改本程序。

本程序按"原样"分发，不提供任何担保，甚至不包含对适销性或特定用途适用性的默示担保。详情请参阅 GNU 通用公共许可协议。你应该已经随本程序收到一份 GNU 通用公共许可协议的副本（见 `LICENSE`）；如果没有，请访问 <https://www.gnu.org/licenses/>。
