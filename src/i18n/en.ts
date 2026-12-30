/**
 * English message catalog (default locale).
 * Keys are dot-separated namespaces: common / cli / scan / apply / match / resolve / format / exif.
 * Placeholders use {name} and are filled in by t().
 */
export const en = {
  // common
  'common.warning': 'Warning: {message}',
  'common.error': 'Error: {message}',
  'common.readFailed': 'read failed: {error}',
  'common.noGps': 'No GPS',
  'common.none': '—',
  'common.skipped': 'Skipped',

  // cli / language
  'cli.unsupportedLocale':
    'Unsupported language: {value} (available: {available})',
  'cli.noImagesFound': 'No images found.',

  // show
  'show.commandDescription': 'Show the GPS coordinates and shooting time of photos',

  // scan
  'scan.commandDescription': 'Scan directories and list which photos have GPS and which do not',
  'scan.summary':
    'Scanned {total} photos: {withGps} with GPS, {noGps} without GPS, {failed} failed to read',
  'scan.withoutGps': 'Without GPS:',
  'scan.withGps': 'With GPS:',
  'scan.failed': 'Failed to read:',
  'scan.failedItem': '  {path}: {error}',

  // apply command
  'apply.commandDescription':
    'Write GPS coordinates from a donor photo into target photos (in place by default; with --output, copies to an output directory first)',
  'apply.warnReadFailed': 'Warning: failed to read {path}: {error}',
  'apply.errNeedTarget':
    'Specify target photos (file/directory/glob); use --from to set the donor',
  'apply.errFromWithoutTarget':
    'Only --from was given; also specify target photos, or add --nearest to use the same path as targets and donors',
  'apply.errNoTargets': 'No target photos found',
  'apply.errNoDonorFrom': 'No photos found via --from: {path}',
  'apply.errNoDonorWithGpsNearest':
    '--from contains no photos with GPS; cannot use nearest matching',
  'apply.errNoDonorWithGpsAuto':
    'Targets contain no photos with GPS; cannot use nearest matching. Use --from to specify a donor',
  'apply.errNeedFromOrNearest':
    'Single-donor mode requires --from with a photo that has GPS (or use --nearest)',
  'apply.errDonorNoGps': 'Donor photo has no GPS coordinates',
  'apply.errMultipleDonors':
    'Donor source contains {count} photos with GPS; specify only one, or add --nearest to match by shooting time',
  'apply.errBadMaxDiff':
    'Cannot parse --max-diff: {value} (examples: 30m, 2h, 1d; 0 means no limit)',
  'apply.donorLabel': 'Donor: {path}  {coords}  {time}  {model}',
  'apply.nearestWithLimit':
    'Nearest matching: {count} donors, max time difference {limit}',
  'apply.nearestNoLimit': 'Nearest matching: {count} donors, no time limit',
  'apply.table.action': 'Action',
  'apply.table.target': 'Target',
  'apply.table.time': 'Shot time',
  'apply.table.donor': 'Donor',
  'apply.table.diff': 'Time diff',
  'apply.action.writeCopy': 'Write copy',
  'apply.action.copyAsIs': 'Copy as-is',
  'apply.action.write': 'Write',
  'apply.action.skipHasGps': 'Skip (has GPS)',
  'apply.action.skipTooFar': 'Skip (beyond time limit)',
  'apply.action.skipNoTime': 'Skip (no shooting time)',
  'apply.nothingToDo': 'No photos need to be written or copied.',
  'apply.summarySkipped':
    'Total: {write} to write, {skip} skipped (has GPS {hasGps}, beyond time limit {tooFar}, no shooting time {noTime})',
  'apply.dryRun': 'dry-run: would write {count} photos; no files modified.',
  'apply.lineWritten': '✔ Write  {name}  {message}',
  'apply.lineCopied': '→ Copy  {name}  {message}',
  'apply.lineSkipped': '- Skip  {name}  {message}',
  'apply.lineFailed': '✘ Failed  {name}  {message}',
  'apply.done': 'Done: {parts}',
  'apply.doneWritten': '{count} written',
  'apply.doneCopied': '{count} copied as-is',
  'apply.doneSkipped': '{count} skipped',
  'apply.doneFailed': '{count} failed',
  'apply.partSeparator': ', ',
  'apply.outputDir': 'Output directory: {dir}',

  // apply.ts result messages
  'apply.msgWritten': 'Wrote {coords}',
  'apply.msgWrittenNoTime': 'Wrote {coords} (donor has no shooting time)',
  'apply.msgCopiedHasGps': 'Copied as-is (already has GPS)',
  'apply.msgCopiedNote': 'Copied as-is ({note})',
  'apply.msgWrittenCopy': 'Wrote copy {coords} → {dest}',
  'apply.errBackupExists': 'Backup file already exists: {path}',
  'apply.errBackupFailed': 'Failed to create backup: {error}',
  'apply.errWriteFailed': 'Write failed',
  'apply.errCopyModeNoOutput': 'Copy mode is missing the output directory',
  'apply.errOutputExists': 'Output file already exists: {path}',
  'apply.errCopyFailed': 'Copy failed: {error}',
  'apply.errWriteCopyFailed': '{error} (copy is at {dest})',

  // match.ts
  'match.errNoValidDonor':
    'Missing a valid donor photo (the donor must have GPS coordinates)',
  'match.errNearestNeedsDonor':
    'Nearest matching requires at least one donor photo with GPS',
  'match.noteHasGps': 'Already has GPS',
  'match.noteDonorNoTime': 'Donor has no shooting time',
  'match.noteTargetNoTime': 'Target has no shooting time; cannot match by time',
  'match.noteCannotComputeDiff': 'Cannot compute the time difference',
  'match.noteTooFar': 'Nearest donor exceeds the time limit',

  // resolve.ts warnings
  'resolve.warnUnsupported': 'Unsupported format, ignored: {path}',
  'resolve.warnBadPattern': 'Cannot resolve path {path}: {error}',
  'resolve.warnNoMatch': 'No images matched: {path}',

  // format.ts durations
  'format.seconds': '{seconds}s',
  'format.minutes': '{minutes}m{seconds}s',
  'format.hours': '{hours}h{minutes}m',
  'format.days': '{days}d{hours}h',

  // exif.ts
  'exif.verifyCoordsFailed':
    'Post-write verification failed: read {lat}, {lon}; expected {wantLat}, {wantLon}',
  'exif.verifyTimeFailed':
    'Post-write verification failed: GPSDateTime read {got}; expected {want}',
  'exif.emptyValue': 'empty'
} as const

export type MessageKey = keyof typeof en
