export { timeDiff, planFixes } from './match.js'
export type { PlanAction, PlannedFix, PlanOptions } from './match.js'
export { applyFixes } from './apply.js'
export type { ApplyOptions, ApplySummary, ResultLine } from './apply.js'
export {
  Journal,
  DEFAULT_LOG_FILE,
  DEFAULT_MAX_ENTRIES,
  newRunId,
  resolveLogPath
} from './journal.js'
export type { JournalDonor, JournalEntry, JournalOptions, JournalPrevious } from './journal.js'
export { rollbackRun } from './rollback.js'
export type { RollbackItem, RollbackOptions, RollbackPlan, RollbackSummary } from './rollback.js'
