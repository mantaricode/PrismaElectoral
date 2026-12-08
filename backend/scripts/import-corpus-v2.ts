import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../src/config.js'
import { pool, closePool } from '../src/db/pool.js'
import { CorpusImporterV2 } from '../src/importer/corpusImporterV2.js'
import { runCorpusMode } from '../src/importer/runCorpusMode.js'
import {
  collectionFiles,
  type CollectionName,
} from '../src/importer/v2Schemas.js'

type Mode = 'validate' | 'dry-run' | 'apply'
const corpusDirectory = fileURLToPath(new URL('../../corpus/', import.meta.url))

function parseMode(args: string[]): Mode {
  if (args.length === 0) return 'validate'
  if (args.length !== 2 || args[0] !== '--mode') {
    throw new Error('Uso: npm run import:corpus -- --mode validate|dry-run|apply')
  }
  const mode = args[1]?.toLowerCase()
  if (mode !== 'validate' && mode !== 'dry-run' && mode !== 'apply') {
    throw new Error('Modo inválido. Usa validate, dry-run o apply.')
  }
  return mode
}

async function loadCorpus() {
  const raw: Record<string, unknown> = {}
  const errors: string[] = []
  for (const [collection, file] of Object.entries(collectionFiles) as [CollectionName, string][]) {
    try {
      raw[collection] = JSON.parse(await readFile(resolve(corpusDirectory, file), 'utf8')) as unknown
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'error desconocido'
      errors.push(`${file}: no se pudo leer o parsear el JSON (${reason}).`)
    }
  }
  return { raw, errors }
}

async function main() {
  let mode: Mode
  try {
    mode = parseMode(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Modo de importación inválido.')
    process.exitCode = 2
    return
  }

  const loaded = await loadCorpus()
  if (loaded.errors.length > 0) {
    console.log(JSON.stringify({
      mode: mode.toUpperCase(),
      status: 'FAILED',
      writesPerformed: false,
      errors: loaded.errors,
    }, null, 2))
    process.exitCode = 1
    return
  }

  try {
    const result = await runCorpusMode(mode, loaded.raw, {
      apply: async (data) => {
        if (config.DB_NAME !== 'prisma_electoral_bd') {
          throw new Error('DB_NAME debe ser prisma_electoral_bd para ejecutar el importador.')
        }
        if (!pool) throw new Error('La conexión a MariaDB no está configurada.')
        return new CorpusImporterV2(pool).apply(data)
      },
      dryRun: async (data) => {
        if (config.DB_NAME !== 'prisma_electoral_bd') {
          throw new Error('DB_NAME debe ser prisma_electoral_bd para ejecutar el importador.')
        }
        if (!pool) throw new Error('La conexión a MariaDB no está configurada.')
        return new CorpusImporterV2(pool).dryRun(data)
      },
    })
    if (result.status === 'FAILED') {
      console.log(JSON.stringify({
        mode: mode.toUpperCase(),
        status: result.status,
        writesPerformed: false,
        errors: result.errors,
        uniqueConflicts: 'uniqueConflicts' in result ? result.uniqueConflicts : [],
        pendientesRevision: result.validation.pendingCandidates,
      }, null, 2))
      process.exitCode = 1
      return
    }

    if (mode === 'validate') {
      const counts = result.counts
      console.log(JSON.stringify({
        mode: 'VALIDATE',
        status: result.status,
        writesPerformed: false,
        counts,
        total: Object.values(counts).reduce((sum, count) => sum + Number(count), 0),
        pendientesRevision: result.pendingCandidates,
        advertencias: result.pendingCandidates.length > 0
          ? [pendingCandidateWarning(result.pendingCandidates)]
          : [],
      }, null, 2))
    } else {
      const { validation: _validation, ...report } = result
      console.log(JSON.stringify({
        ...report,
        pendientesRevision: result.pendingCandidates,
        advertencias: result.pendingCandidates.length > 0
          ? [pendingCandidateWarning(result.pendingCandidates)]
          : [],
      }, null, 2))
    }
  } catch (error) {
    console.error(`Importación revertida: ${error instanceof Error ? error.message : 'error desconocido'}`)
    process.exitCode = 1
  } finally {
    if (mode === 'apply' || mode === 'dry-run') await closePool()
  }
}

function pendingCandidateWarning(candidates: readonly string[]) {
  return `AVISO: requieren revisión manual antes de apply: ${candidates.join('; ')}.`
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido al importar el corpus.')
  process.exitCode = 1
})
