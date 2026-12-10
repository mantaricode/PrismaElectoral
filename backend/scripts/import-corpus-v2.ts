import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../src/config.js'
import { pool, closePool } from '../src/db/pool.js'
import { CorpusImporterV2 } from '../src/importer/corpusImporterV2.js'
import { runCorpusMode } from '../src/importer/runCorpusMode.js'
import {
  collectionsForScope,
  collectionFiles,
  type CorpusScope,
  type CollectionName,
} from '../src/importer/v2Schemas.js'

type Mode = 'validate' | 'dry-run' | 'apply'
type ImportOptions = { mode: Mode; scope: CorpusScope }
const corpusDirectory = fileURLToPath(new URL('../../corpus/', import.meta.url))

function parseOptions(args: string[]): ImportOptions {
  let mode: Mode = 'validate'
  let scope: CorpusScope = 'all'
  const seen = new Set<string>()

  for (let index = 0; index < args.length; index += 2) {
    const option = args[index]
    const value = args[index + 1]
    if (
      !['--mode', '--scope'].includes(option ?? '') ||
      !value ||
      seen.has(option!)
    ) {
      throw new Error(
        'Uso: npm run import:corpus -- [--mode validate|dry-run|apply] [--scope planes|candidatos|listas]',
      )
    }
    seen.add(option!)

    if (option === '--mode') {
      if (value !== 'validate' && value !== 'dry-run' && value !== 'apply') {
        throw new Error('Modo inválido. Usa validate, dry-run o apply.')
      }
      mode = value
    } else {
      if (value !== 'planes' && value !== 'candidatos' && value !== 'listas') {
        throw new Error('Alcance inválido. Usa --scope planes, --scope candidatos o --scope listas.')
      }
      scope = value
    }
  }

  return { mode, scope }
}

async function loadCorpus(scope: CorpusScope) {
  const raw: Record<string, unknown> = {}
  const errors: string[] = []
  const selectedCollections = new Set(collectionsForScope(scope))
  for (const [collection, file] of Object.entries(collectionFiles) as [CollectionName, string][]) {
    if (!selectedCollections.has(collection)) continue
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
  let options: ImportOptions
  try {
    options = parseOptions(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Modo de importación inválido.')
    process.exitCode = 2
    return
  }

  const { mode, scope } = options
  const loaded = await loadCorpus(scope)
  if (loaded.errors.length > 0) {
    console.log(JSON.stringify({
      mode: mode.toUpperCase(),
      scope: scope === 'all' ? undefined : scope,
      status: 'FAILED',
      writesPerformed: false,
      errors: loaded.errors,
    }, null, 2))
    process.exitCode = 1
    return
  }

  try {
    const result = await runCorpusMode(mode, loaded.raw, {
      apply: async (data, importScope) => {
        if (config.DB_NAME !== 'prisma_electoral_bd') {
          throw new Error('DB_NAME debe ser prisma_electoral_bd para ejecutar el importador.')
        }
        if (!pool) throw new Error('La conexión a MariaDB no está configurada.')
        return new CorpusImporterV2(pool).apply(data, importScope)
      },
      dryRun: async (data, importScope) => {
        if (config.DB_NAME !== 'prisma_electoral_bd') {
          throw new Error('DB_NAME debe ser prisma_electoral_bd para ejecutar el importador.')
        }
        if (!pool) throw new Error('La conexión a MariaDB no está configurada.')
        return new CorpusImporterV2(pool).dryRun(data, importScope)
      },
    }, scope)
    if (result.status === 'FAILED') {
      console.log(JSON.stringify({
        mode: mode.toUpperCase(),
        scope: scope === 'all' ? undefined : scope,
        status: result.status,
        writesPerformed: false,
        errors: result.errors,
        uniqueConflicts: 'uniqueConflicts' in result ? result.uniqueConflicts : [],
        pendientesRevision: result.validation.pendingCandidates,
        truncaciones: result.validation.truncations,
        normalizaciones: result.validation.normalizations,
      }, null, 2))
      process.exitCode = 1
      return
    }

    if (mode === 'validate') {
      const counts = result.counts
      console.log(JSON.stringify({
        mode: 'VALIDATE',
        scope: scope === 'all' ? undefined : scope,
        status: result.status,
        writesPerformed: false,
        counts,
        total: Object.values(counts).reduce((sum, count) => sum + Number(count), 0),
        pendientesRevision: result.pendingCandidates,
        truncaciones: result.truncations,
        normalizaciones: result.normalizations,
        advertencias: result.pendingCandidates.length > 0
          ? [pendingCandidateWarning(result.pendingCandidates)]
          : [],
      }, null, 2))
    } else {
      const { validation: _validation, ...report } = result
      console.log(JSON.stringify({
        scope: scope === 'all' ? undefined : scope,
        ...report,
        pendientesRevision: result.pendingCandidates,
        truncaciones: result.truncations,
        normalizaciones: result.normalizations,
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
