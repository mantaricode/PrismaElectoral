import { access, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectionFiles, validateCorpusCollections } from '../src/importer/corpus.js'
import { CorpusImporter } from '../src/importer/CorpusImporter.js'
import { closePool, pool } from '../src/db/pool.js'
import { config } from '../src/config.js'

type Mode = 'validate' | 'dry-run' | 'apply'

const corpusDirectoryUrl = new URL('../../corpus/', import.meta.url)
const corpusDirectory = fileURLToPath(corpusDirectoryUrl)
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

async function readJson(path: string): Promise<{ value?: unknown; error?: string }> {
  let contents: string
  try {
    contents = await readFile(path, 'utf8')
  } catch (error) {
    return { error: `${path}: no se pudo leer el archivo: ${error instanceof Error ? error.message : 'error desconocido'}` }
  }
  try {
    return { value: JSON.parse(contents) as unknown }
  } catch (error) {
    return { error: `${path}: JSON inválido: ${error instanceof Error ? error.message : 'error desconocido'}` }
  }
}

async function validateDocumentPaths(collections: Record<string, unknown>, errors: string[]) {
  const sources = collections.sources
  if (!Array.isArray(sources)) return

  const documentsDirectory = resolve(corpusDirectory, 'documents')
  let realDocumentsDirectory: string
  try {
    realDocumentsDirectory = await realpath(documentsDirectory)
  } catch {
    errors.push('documents/: no se pudo resolver el directorio de documentos.')
    return
  }

  for (const [index, rawSource] of sources.entries()) {
    if (typeof rawSource !== 'object' || rawSource === null || !('documentPath' in rawSource)) continue
    const documentPath = rawSource.documentPath
    if (typeof documentPath !== 'string') continue

    const resolvedPath = resolve(corpusDirectory, documentPath)
    const relativePath = relative(documentsDirectory, resolvedPath)
    if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
      errors.push(`sources.json[${index}].documentPath: la ruta sale de documents/.`)
      continue
    }

    try {
      await access(resolvedPath)
      const actualPath = await realpath(resolvedPath)
      const actualRelative = relative(realDocumentsDirectory, actualPath)
      if (actualRelative === '..' || actualRelative.startsWith(`..${sep}`) || isAbsolute(actualRelative)) {
        errors.push(`sources.json[${index}].documentPath: el archivo resuelve fuera de documents/.`)
      }
    } catch {
      errors.push(`sources.json[${index}].documentPath: no existe el documento referido.`)
    }
  }
}

async function main() {
  const mode = parseMode(process.argv.slice(2))
  const manifestResult = await readJson(resolve(corpusDirectory, 'manifest.json'))
  const collectionEntries = await Promise.all(
    Object.entries(collectionFiles).map(async ([name, file]) => [name, await readJson(resolve(corpusDirectory, file))] as const),
  )
  const collections: Record<string, unknown> = {}
  const readErrors = []
  for (const [name, result] of collectionEntries) {
    if (result.error) readErrors.push(result.error)
    else collections[name] = result.value
  }

  const errors = [...readErrors]
  if (manifestResult.error) errors.push(manifestResult.error)
  const validation = validateCorpusCollections(manifestResult.value, collections)
  errors.push(...validation.errors)
  if (errors.length === 0) await validateDocumentPaths(collections, errors)

  const readyForApply = errors.length === 0 &&
    validation.errors.length === 0 &&
    validation.invalidRecords === 0 &&
    validation.incorrectReferences.length === 0 &&
    validation.dependencyCycles.length === 0

  const report: Record<string, unknown> = {
    mode: mode.toUpperCase(),
    databaseConnection: false,
    writesPerformed: false,
    applyEnabled: mode === 'apply',
    readyForApply,
    counts: validation.counts,
    tableCounts: validation.tableCounts,
    validRecords: validation.validRecords,
    invalidRecords: validation.invalidRecords,
    resolvedReferences: validation.resolvedReferences,
    incorrectReferences: validation.incorrectReferences,
    duplicates: validation.duplicates,
    operations: mode === 'dry-run' ? validation.operations : [],
    processingOrder: mode === 'dry-run' ? validation.processingOrder : undefined,
    tableProcessingOrder: mode === 'dry-run' ? validation.tableProcessingOrder : undefined,
    dependencyCycles: validation.dependencyCycles,
    warnings: validation.warnings,
    diagnostics: validation.diagnostics,
    errors,
  }

  if (mode === 'apply') {
    if (!readyForApply) {
      report.status = 'FAILED'
      report.transaction = 'NOT_STARTED'
      console.log(JSON.stringify(report, null, 2))
      process.exitCode = 1
      return
    }
    if (!pool) {
      report.status = 'FAILED'
      report.databaseConnection = false
      report.transaction = 'NOT_STARTED'
      report.errors = [...errors, 'DATABASE_NOT_CONFIGURED: el pool de MariaDB no está disponible.']
      console.log(JSON.stringify(report, null, 2))
      process.exitCode = 1
      return
    }
    if (config.DB_NAME !== 'prisma_electoral_bd') {
      report.status = 'FAILED'
      report.databaseConnection = false
      report.transaction = 'NOT_STARTED'
      report.errors = [...errors, `DB_NAME inválido: se esperaba prisma_electoral_bd y se obtuvo ${config.DB_NAME}.`]
      console.log(JSON.stringify(report, null, 2))
      process.exitCode = 1
      return
    }

    try {
      await pool.query('SELECT 1')
      const validCollections = Object.fromEntries(
        Object.entries(collections).map(([name, value]) => [name, value]),
      ) as Record<import('../src/validation/corpusSchemas.js').CorpusCollectionName, Array<Record<string, unknown> & { externalId: string }>>
      const importReport = await new CorpusImporter(config.DB_NAME).apply(validCollections)
      Object.assign(report, importReport)
      if (importReport.status !== 'COMPLETED') process.exitCode = 1
    } catch (error) {
      report.status = 'FAILED'
      report.transaction = 'ROLLED_BACK'
      report.errors = [...errors, error instanceof Error ? error.message : 'Error desconocido durante apply.']
      process.exitCode = 1
    }
  }

  console.log(JSON.stringify(report, null, 2))
  if (errors.length > 0) process.exitCode = 1
  await closePool()
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido al validar el corpus.')
  process.exitCode = 1
})
