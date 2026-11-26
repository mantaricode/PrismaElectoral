import { access, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectionFiles, validateCorpusCollections } from '../src/importer/corpus.js'

type Mode = 'validate' | 'dry-run' | 'apply'

const corpusDirectoryUrl = new URL('../../corpus/', import.meta.url)
const corpusDirectory = fileURLToPath(corpusDirectoryUrl)
const dependencyOrder = [
  'elecciones',
  'partidos_politicos',
  'candidatos',
  'temas',
  'fuentes',
  'candidaturas',
  'planes_gobierno',
  'propuestas',
  'propuesta_acciones',
  'propuesta_indicadores',
  'propuesta_tema',
  'plan_fuente',
  'propuesta_evidencia',
  'candidato_evidencia',
  'partido_evidencia',
  'antecedentes',
  'antecedente_evidencia',
  'conflictos_documentales',
  'conflicto_fuente',
]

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
  if (mode === 'apply') {
    throw new Error('APPLY no está habilitado. No se abrió una conexión ni se realizaron escrituras.')
  }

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

  const report: Record<string, unknown> = {
    mode: mode.toUpperCase(),
    databaseConnection: false,
    writesPerformed: false,
    applyEnabled: false,
    readyForApply: false,
    counts: validation.counts,
    tableCounts: validation.tableCounts,
    dependencyOrder: mode === 'dry-run' ? dependencyOrder : undefined,
    errors,
  }
  console.log(JSON.stringify(report, null, 2))
  if (errors.length > 0) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido al validar el corpus.')
  process.exitCode = 1
})
