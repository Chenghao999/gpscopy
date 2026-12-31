# gpscopy TODO / Roadmap

> Synced with the local plan at `~/Documents/GitHub/TODO.md`.

## v0.1.x (done)

- [x] CLI: `show` / `scan` / `apply`
- [x] Single donor (`--from`) and nearest-time matching (`--nearest` + `--max-diff`)
- [x] In-place writes (`--backup` creates `.orig`) and copy mode (`--output` preserves directory structure)
- [x] Formats: Sony ARW / HIF, JPEG, iPhone HEIC / HEIF, common other RAW formats, TIFF / PNG / WebP
- [x] Safety: `--dry-run`, existing GPS skipped by default, output/backup conflicts error out, read-back verification
- [x] Fix: south/west sign handling; inconsistent timezone parsing across photos causing wrong time differences
- [x] GPS time and status fields written like camera-native files: `GPSTimeStamp` / `GPSDateStamp` (from the target's own shooting time converted to UTC with `OffsetTime*`) plus `GPSStatus` / `GPSMeasureMode` / `GPSDifferential`
- [x] i18n: modular message catalogs (`src/i18n/`), English default with a Simplified Chinese (`zh-CN`) translation; `--lang` / `GPSCOPY_LANG`
- [x] Metadata: when EXIF GPS is missing, fall back to `XMP:GPSLatitude/GPSLongitude` on read (exiftool-vendored merges XMP-exif GPS under the same names; EXIF wins, negative S/W values handled; covered by tests). Writing XMP GPS was evaluated and intentionally left out: EXIF GPS is what viewers read, and mirroring coordinates into XMP would duplicate data (can become an optional flag later)
- [x] Windows install and usage notes in README (EN + zh-CN)
- [x] License: GPL-3.0 (GPLv3 text in `LICENSE`, `package.json` -> `GPL-3.0-only`)
- [x] CI: GitHub Actions (`.github/workflows/ci.yml`) running typecheck + test + build on ubuntu / macOS / Windows with Node 22 and 24, plus a CLI smoke test (includes an EXIF write round-trip with the bundled ExifTool on windows-latest)
- [x] Operation journal + rollback: JSONL record per written photo (donor path/coords, target path, previous GPS state, backup path, exact tags/values written) in `~/.gpscopy/journal.jsonl` (override `--log` / `GPSCOPY_LOG`, keeps the latest 10,000 records, git-ignored via `*.jsonl`, `*.log`, `.gpscopy/`, `logs/`); `gpscopy log` viewer; `gpscopy rollback [--run <id>] [--dry-run]` restores from `.orig` backup, previous GPS, or removes added GPS
- [x] Special-character-safe file handling: existing paths are used literally; glob patterns resolve the longest existing directory prefix first (folders named like `照片 [2026] (test) & 备份` work); names with spaces, CJK, narrow no-break space and `[ ] ( ) & $ ; # '` covered by tests; paths starting with `-` work after `--`
- [x] README: Status section + badge marking the tool usable/verified (2026-12-31, real A7 V 162-photo shoot: apply → log → rollback → re-apply, 0 failures)
- [x] Modular architecture by feature: `src/commands/` (one file per CLI subcommand), `src/operations/` (match / apply / journal / rollback, CLI-independent), `src/exif/` (read / write with barrel), `src/core/` (types / extensions / resolve / format), `src/i18n/`; public programmatic API at `src/index.ts` (package `main`/`exports`, `.d.ts` declarations) for future upgrades / GUI wrapper
- [x] vitest tests (including a real A7M5 ARW write check)

## Backlog

- [ ] Real-machine test on Windows (`npx -y pnpm@11.18.0 install`, then run); add test samples
- [ ] Validate writes with samples from other camera RAW formats (CR3 / NEF / RAF, etc.)
- [ ] Metadata notes in docs (see below)
- [ ] (Optional) single-file executable packaging (Node SEA / pkg) so Node is not required
- [ ] (Optional) wrap the CLI core in Tauri if a GUI is wanted later

## Metadata notes

| Metadata | What it is | Relation to GPS | gpscopy handling |
|---|---|---|---|
| EXIF | Shooting parameters (time, aperture, shutter, model, lens, etc.) | GPS coordinates live in the EXIF GPS IFD, the most common source | read / write |
| TIFF / IFD | Low-level directory structure (IFD = tag directory); JPEG's EXIF is a TIFF segment; RAW files like ARW / CR2 / NEF are TIFF-based | GPS coordinates are the TIFF GPS IFD (0x8825) | handled by ExifTool |
| MakerNotes | Camera-vendor private data | No GPS, but must be preserved when reading/writing RAW | preserved by ExifTool |
| XMP | Adobe XML metadata (Lightroom rating, keywords, edit history; a few tools also write GPS) | A few tools only write `XMP:GPSLatitude/GPSLongitude` and leave EXIF GPS empty | not read / written yet (todo) |
| IPTC | Legacy news/stock metadata (caption, keywords, author) | Generally no GPS | irrelevant |
| ICC | Color profile | Irrelevant | irrelevant |
