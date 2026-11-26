import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const vitestCli = resolve('node_modules/vitest/vitest.mjs')
const child = spawn(process.execPath, [
  vitestCli,
  'run',
  'src/integration/crudMariaDb.integration.test.ts',
  '--pool=forks',
  '--maxWorkers=1',
  '--no-file-parallelism',
], {
  env: { ...process.env, RUN_MARIADB_INTEGRATION: '1' },
  stdio: 'inherit',
})

child.on('error', (error) => {
  console.error('Unable to start MariaDB integration tests:', error.message)
  process.exitCode = 1
})
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
