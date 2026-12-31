import { Command } from 'commander'
import { VERSION } from '../version.js'
import { LANG_OPTION_DESCRIPTION } from './shared.js'
import { registerShow } from './show.js'
import { registerScan } from './scan.js'
import { registerApply } from './apply.js'
import { registerLog } from './log.js'
import { registerRollback } from './rollback.js'

/** Build the full CLI command tree. Call after the output locale has been set. */
export function createProgram(): Command {
  const program = new Command()

  program
    .name('gpscopy')
    .description('Photo GPS copy tool: read coordinates from a photo (or a batch) with GPS and write them into other photos that lack GPS')
    .version(VERSION)
    .option('--lang <locale>', LANG_OPTION_DESCRIPTION)

  registerShow(program)
  registerScan(program)
  registerApply(program)
  registerLog(program)
  registerRollback(program)

  return program
}
