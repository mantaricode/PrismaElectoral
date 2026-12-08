import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { finished } from 'node:stream/promises'
import { config } from '../src/config.js'

const backupDirectory = 'C:\\respaldos\\prisma'
const dumpExecutable = 'C:\\xampp\\mysql\\bin\\mysqldump.exe'

async function main() {
  if (config.DB_NAME !== 'prisma_electoral_bd') {
    throw new Error('DB_NAME debe ser prisma_electoral_bd para crear el respaldo.')
  }
  const timestamp = new Date().toISOString().replace(/[:.]/gu, '-')
  const outputPath = resolve(backupDirectory, `prisma_electoral_bd-${timestamp}.sql`)
  await mkdir(backupDirectory, { recursive: true })

  const dump = spawn(dumpExecutable, [
    `--host=${config.DB_HOST}`,
    `--port=${config.DB_PORT}`,
    `--user=${config.DB_USER}`,
    '--single-transaction',
    '--routines',
    '--triggers',
    config.DB_NAME,
  ], {
    env: { ...process.env, MYSQL_PWD: config.DB_PASSWORD },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const output = createWriteStream(outputPath, { flags: 'wx' })
  let stderr = ''
  dump.stderr.setEncoding('utf8')
  dump.stderr.on('data', (chunk: string) => {
    stderr += chunk
  })
  dump.stdout.pipe(output)

  const [exitCode] = await Promise.all([
    new Promise<number | null>((resolveExit, reject) => {
      dump.once('error', reject)
      dump.once('close', resolveExit)
    }),
    finished(output),
  ])
  if (exitCode !== 0) {
    throw new Error(`mysqldump terminó con código ${String(exitCode)}: ${stderr.trim()}`)
  }
  const backup = await stat(outputPath)
  if (backup.size === 0) throw new Error(`El respaldo quedó vacío: ${outputPath}`)
  console.log(JSON.stringify({
    status: 'BACKUP_CREATED',
    file: outputPath,
    bytes: backup.size,
    database: config.DB_NAME,
  }, null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido al crear el respaldo.')
  process.exitCode = 1
})
