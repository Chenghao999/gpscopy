# gpscopy

[![CI](https://github.com/Chenghao999/gpscopy/actions/workflows/ci.yml/badge.svg)](https://github.com/Chenghao999/gpscopy/actions/workflows/ci.yml)
[![Status: usable](https://img.shields.io/badge/status-usable-brightgreen.svg)](#status)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg)](#supported-formats)
[![GitHub stars](https://img.shields.io/github/stars/Chenghao999/gpscopy.svg)](https://github.com/Chenghao999/gpscopy/stargazers)

> English · [Chinese](README.zh-CN.md)

A cross-platform photo GPS copy tool (Node.js CLI): read the GPS coordinates from a photo that has them, and batch-write them into other photos that are missing GPS.

The real-world problem it solves: you forgot to turn on phone location while shooting, so some photos have no GPS. Later, with one (or several) photos that do have GPS, you copy the coordinates in bulk into the EXIF of the rest. Writing is done by [ExifTool](https://exiftool.org/) (bundled by `exiftool-vendored`, so there is nothing extra to install on Windows / macOS / Linux).

## Status

**Usable — verified.** Last verified on 2026-12-31 on a real Sony Alpha 7 V (ILCE-7M5) shoot: 162 photos (81 ARW + 81 HIF pairs).

- `scan` found 140 photos with GPS and 22 without
- `apply --nearest` filled the 22 photos with 0 failures; the written GPS block matches camera-native files, including `GPSTimeStamp` / `GPSDateStamp` (`GPSDateTime`) derived from each photo's own shooting time
- `exiftool -validate` results stay identical to the untouched camera files; embedded previews / thumbnails are unchanged
- `gpscopy log` listed the records; `gpscopy rollback` removed the 22 added GPS blocks with 0 failures, and re-applying worked again; shooting time and other metadata stayed intact
- Tested locally on macOS; Linux and Windows are covered by CI (Node 22 & 24: typecheck, tests including real ExifTool read/write, build, CLI smoke test)

## Screenshots

Scan a folder and preview a nearest-match plan (`--dry-run`):

![gpscopy scan and dry-run](docs/screenshots/demo-scan-apply.png)

Write GPS into the photos that are missing it (`--nearest --backup`):

![gpscopy apply](docs/screenshots/demo-apply.png)

Chinese CLI output (`--lang zh-CN`):

![gpscopy Chinese output](docs/screenshots/demo-zh.png)

## Install

Requires Node.js >= 22.13 (pnpm 11 requires Node.js 22.13+).

```bash
pnpm install
pnpm build          # compile to dist/
pnpm link --global  # then use the gpscopy command directly (or run: node dist/cli.js ...)
```

Tip: use pnpm 11 (`npm install -g pnpm@11`). During development you can also run `pnpm dev -- <args>` (via tsx).

### Windows

Requires Node.js 22.13+ and PowerShell (or Windows Terminal / cmd). Install pnpm 11 first if you do not have it: `npm install -g pnpm@11`.

```powershell
pnpm install
pnpm build

# Run directly without linking (works in PowerShell and cmd)
node .\dist\cli.js scan "D:\Photos\20261220_trip"
node .\dist\cli.js apply "D:\Photos\20261220_trip" --nearest --dry-run

# Or link globally and use the gpscopy command directly
pnpm link --global
gpscopy apply "D:\Photos\20261220_trip" --nearest --backup
```

Notes:

- Wrap paths containing spaces or CJK characters in double quotes.
- Pass globs in double quotes, e.g. `--from "donors/*.ARW"`; gpscopy expands globs itself, so PowerShell / cmd do not need to.
- ExifTool is bundled by `exiftool-vendored`, so nothing else needs to be installed. If SmartScreen / antivirus prompts on first run, allow the bundled `exiftool.exe`.
- If PowerShell cannot find `gpscopy` after `pnpm link --global`, run `pnpm setup` once and reopen the terminal.

## Usage

### 1. Show a photo's GPS / capture time

```bash
gpscopy show ./raw/A7V08402.ARW
gpscopy show ./20261220_trip
```

### 2. Scan a folder: which photos have GPS, which don't

```bash
gpscopy scan ./20261220_trip
gpscopy scan ./20261220_trip --json   # for scripts
gpscopy scan ./20261220_trip --all    # also list photos that have GPS
```

Directories are scanned recursively (`raw/`, `jpeg/` subfolders are included).

### 3. Copy GPS in bulk

**Single donor**: one photo with GPS → all targets. Preview with `--dry-run` first:

```bash
gpscopy apply ./20261220_trip --from ./20261220_trip/raw/A7V08402.ARW --dry-run
gpscopy apply ./20261220_trip --from ./20261220_trip/raw/A7V08402.ARW
```

**Nearest match**: when the folder has multiple locations / several photos with GPS, each photo missing GPS takes the coordinates from the closest donor by capture time (default max time difference: 30 minutes):

```bash
# Use every photo in the targets that already has GPS as a donor
gpscopy apply ./20261220_trip --nearest --dry-run
gpscopy apply ./20261220_trip --nearest

# Or give the donor source explicitly (multiple files / folder / glob)
gpscopy apply ./trip --from ./donors --nearest --max-diff 2h
```

**In-place vs. copy to a new folder**:

```bash
# In-place (default). --backup saves the original as <filename>.orig first
gpscopy apply ./20261220_trip --nearest --backup

# Copy mode: originals are untouched, output keeps the original folder layout
gpscopy apply ./20261220_trip --nearest --output ./fixed
# → ./fixed/raw/A7V08371.ARW, ./fixed/jpeg/A7V08371.JPG ...
```

### Options

| Option | Description |
|---|---|
| `--from <path>` | Donor: a photo, folder or glob (e.g. `"donors/*.ARW"`) |
| `--nearest` | Nearest-time matching; without `--from`, photos in the targets that have GPS are used as donors |
| `--max-diff <duration>` | Max time difference for nearest mode: `30m`, `2h`, `1d`; `0` = no limit (default `30m`) |
| `--output <dir>` | Copy mode: keep relative folder layout, never modify originals; fails instead of overwriting existing output files |
| `--backup` | In-place mode: back up the original as `<filename>.orig` before writing |
| `--overwrite` | Also overwrite photos that already have GPS (skipped by default) |
| `--dry-run` | Only print the plan, touch nothing |
| `--no-recursive` | Do not descend into subdirectories |
| `--lang <locale>` | Output language: `en` (default) or `zh-CN` |
| `--log <file>` | Operation journal file (default `~/.gpscopy/journal.jsonl`; env `GPSCOPY_LOG`, `off` disables) |

### Special characters in file names

File and folder names containing spaces, CJK characters, emoji, a narrow no-break space, or characters that are special to shells and glob engines (`[ ] ( ) & $ ; # '`) are supported:

- an existing file or folder path is always used literally (never interpreted as a glob)
- for glob patterns, the longest existing directory prefix is resolved literally first, then only the remaining part is treated as a pattern — e.g. `gpscopy apply "photos [2026] (client) & backup/*.ARW" --nearest` works
- a path that starts with `-` must be placed after `--`: `gpscopy scan -- "-weird-name.JPG"`

### Output language

The CLI and docs use English by default. Chinese output is available via the built-in translation catalog:

```bash
gpscopy scan ./20261220_trip --lang zh-CN     # --lang works before or after the subcommand
GPSCOPY_LANG=zh-CN gpscopy scan ./20261220_trip
```

Priority: `--lang` > `GPSCOPY_LANG` environment variable > English. Supported values: `en`, `zh-CN` (tags like `zh`, `zh_CN`, `en-US` are normalized). Unsupported values print an error and exit with code 1.

## Supported formats

- **RAW**: Sony `.ARW` (tested on Alpha 7 V / ILCE-7M5), `.SR2/.SRF`; Canon `.CR2/.CR3`; Nikon `.NEF/.NRW`; Fujifilm `.RAF`; Panasonic `.RW2`; Leica `.RWL`; Olympus/OM `.ORF`; Pentax `.PEF`; `.DNG`, etc.
- **JPEG**: `.jpg` / `.jpeg`
- **HEIF**: iPhone `.HEIC/.HEIF/.HIF`, `.AVIF`, and in-camera Sony `.HIF`
- **Other**: `.tif/.tiff/.png/.webp`

After writing, the coordinates are read back and verified. Southern/western hemispheres (negative coordinates) are written as signed decimal degrees, with the correct N/S/E/W refs.

## What gets written

GPS coordinates are copied from the donor; the GPS time and status fields are derived from the **target photo itself**, so the GPS block matches what a camera writes natively:

| Tag | Value |
|---|---|
| `GPSLatitude` / `GPSLatitudeRef`, `GPSLongitude` / `GPSLongitudeRef` | donor coordinates (N/S/E/W set automatically) |
| `GPSVersionID` | `2.3.0.0` |
| `GPSMapDatum` | `WGS-84` |
| `GPSTimeStamp` + `GPSDateStamp` → `GPSDateTime` | target's own shooting time (`DateTimeOriginal`) converted to UTC using the file's `OffsetTimeOriginal` / `OffsetTime` (whole seconds, same as camera-native files) |
| `GPSStatus` | `Measurement Active` |
| `GPSMeasureMode` | `2-Dimensional Measurement` |
| `GPSDifferential` | `No Correction` |

- Altitude is not copied.
- If the target file carries no timezone offset of its own (`OffsetTime*`), no GPS time is written (inferred zones are never used); coordinates and status fields are still written.
- Other metadata (`DateTimeOriginal`, `OffsetTime*`, `SubSecTime*`, `XMP`, MakerNotes, embedded previews) is preserved by ExifTool.

### Reading GPS and metadata

- GPS coordinates are read from the EXIF GPS IFD first. If a photo has no EXIF GPS, gpscopy falls back to XMP (`XMP-exif:GPSLatitude` / `GPSLongitude`, e.g. written by Lightroom or similar tools, with negative values for S/W). Such photos are treated as already having GPS and skipped by default.
- Shooting time comes from EXIF `DateTimeOriginal` / `CreateDate` (never from GPS time); the timezone offset comes from `OffsetTimeOriginal` / `OffsetTime` / `OffsetTimeDigitized`.
- Writing only updates the EXIF GPS block. XMP GPS is intentionally not written — it would duplicate the same coordinates in a second place and common viewers read EXIF GPS; it can be added behind an optional flag later if needed.

## Safety

- Photos that already have GPS are skipped by default; `--dry-run` shows the whole plan (target, donor, time difference)
- Use `--backup` with in-place mode; copy mode never modifies originals
- Copy mode keeps the folder structure (no more flattening/overwriting same-named files like the old PhotoMate)
- Existing output / backup files cause an error rather than being overwritten

## Journal and rollback

Every written photo is recorded in a local JSONL operation journal so a run can be audited or undone. One line per written photo:

- `runId` and time, mode (`inplace` / `copy`)
- donor photo path, coordinates and donor shooting time
- written file path (copy mode also records the original source path) and the backup path if `--backup` was used
- previous GPS state (whether it had GPS, old coordinates and GPS time)
- the exact GPS tags and values written: `GPSLatitude`, `GPSLongitude`, `GPSLatitudeRef`, `GPSLongitudeRef`, `GPSVersionID`, `GPSMapDatum`, `GPSStatus`, `GPSMeasureMode`, `GPSDifferential`, `GPSTimeStamp`, `GPSDateStamp`

Storage:

- Default file: `~/.gpscopy/journal.jsonl` — override with `--log <file>` or the `GPSCOPY_LOG` env variable (`GPSCOPY_LOG=off` disables the journal)
- Only the most recent **10,000 records** are kept; older lines are trimmed automatically
- The journal never leaves the machine: `*.jsonl`, `*.log`, `.gpscopy/` and `logs/` are in `.gitignore`, so it is not committed or uploaded to GitHub

```bash
# View the latest journal records (default 20; --json for scripts)
gpscopy log
gpscopy log --limit 50 --json

# Preview / undo the most recent apply run (or a specific run id)
gpscopy rollback --dry-run
gpscopy rollback
gpscopy rollback --run 20261230-193000-a1b2
```

Rollback processes the run's records newest first:

- if a `.orig` backup was recorded and still exists, the file is restored from it byte-for-byte
- otherwise, if the photo previously had GPS, the previous coordinates and GPS time are restored
- otherwise the GPS tags added by the run are removed (`-gps:all=`)
- a file is skipped if its current coordinates no longer match the logged write (it was edited afterwards)

## Development & tests

```bash
pnpm typecheck
pnpm test
pnpm build

# Optional: run a write check against a real RAW sample (copied to a temp dir first)
GPSCOPY_TEST_ARW=/path/to/A7M5.ARW pnpm test
```

## Structure

Organized as feature modules — each module has one responsibility and a barrel `index.ts`, so new commands, formats, or operations can be added without touching unrelated code.

```
src/
  cli.ts                  CLI entry point (locale resolution, program run, shutdown)
  index.ts                public programmatic API (exports core / exif / operations / i18n)
  version.ts              version constant
  commands/               one file per CLI subcommand (thin: options -> modules -> output)
    program.ts            createProgram(): wires all subcommands and global options
    show.ts               show
    scan.ts               scan
    apply.ts              apply (plan preview + execution)
    log.ts                log (journal viewer)
    rollback.ts           rollback (undo a logged run)
    shared.ts             option descriptions, displayPath, warning printing
  operations/             the core workflow, independent of the CLI
    match.ts              planFixes: single-donor / nearest-time matching
    apply.ts              applyFixes: in-place (backup) and copy mode + journal records
    journal.ts            JSONL operation journal (last 10,000 records, local only)
    rollback.ts           rollbackRun: restore backup / previous GPS, or remove GPS
    index.ts              barrel exports
  exif/                   EXIF layer (exiftool-vendored)
    read.ts               readPhoto(s): shooting time, UTC, GPS (EXIF with XMP fallback)
    write.ts              writeGps / removeGps with read-back verification
    index.ts              barrel exports + shutdownExifTool
  core/                   shared primitives
    types.ts              PhotoInfo, hasGps
    extensions.ts         supported image formats
    resolve.ts            file/folder/glob collection, special-character-safe paths
    format.ts             coordinate, time, duration formatting/parsing
  i18n/                   localization module
    index.ts              locale resolution, t() interpolation
    en.ts                 English message catalog (default)
    zh-CN.ts              Simplified Chinese translation catalog
tests/                    vitest unit tests + end-to-end tests on a minimal JPEG fixture
```

The same modules are importable from Node code via the package entry (`import { readPhoto, planFixes, applyFixes, rollbackRun, Journal } from 'gpscopy'`), which keeps a future GUI wrapper (e.g. Tauri) thin.

## License

[GNU General Public License v3.0 (GPL-3.0)](LICENSE)

Copyright (C) 2026 gpscopy.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, version 3 of the License.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details. You should have received a copy of the GNU General Public License along with this program. If not, see <https://www.gnu.org/licenses/>.
