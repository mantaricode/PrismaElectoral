import { randomUUID } from 'node:crypto'
import { readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  collectionFiles,
  type CollectionName,
} from '../src/importer/v2Schemas.js'
import {
  planDraftCollections,
  promoteApprovedPlanDraft,
} from '../src/extraction/planPromotion.js'
import { workDirectory, writeJson } from '../src/extraction/extractionSupport.js'

const corpusDirectory = fileURLToPath(new URL('../../corpus/', import.meta.url))
const draftsDirectory = resolve(workDirectory, 'drafts')

function parseArgs(args: string[]) {
  if (args.length !== 2 || args[0] !== '--draft' || !args[1]) {
    throw new Error('Uso: npm run promote:plan -- --draft <directorio-de-borrador>')
  }
  return args[1]
}

async function readJson(path: string) {
  return JSON.parse(await readFile(path, 'utf8')) as unknown
}

async function resolveDraftDirectory(input: string) {
  const target = resolve(input)
  const relativePath = relative(draftsDirectory, target)
  if (
    relativePath === '' ||
    relativePath === '..' ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    throw new Error('El borrador debe estar dentro de backend/.work/pdf-extraction/drafts/.')
  }

  const [realDraftsDirectory, realTarget] = await Promise.all([
    realpath(draftsDirectory),
    realpath(target),
  ])
  const realRelative = relative(realDraftsDirectory, realTarget)
  if (realRelative === '..' || realRelative.startsWith(`..${sep}`) || isAbsolute(realRelative)) {
    throw new Error('El directorio del borrador resuelve fuera de backend/.work/pdf-extraction/drafts/.')
  }
  return realTarget
}

async function loadCorpus() {
  const data: Record<string, unknown> = {}
  for (const [name, file] of Object.entries(collectionFiles) as [CollectionName, string][]) {
    data[name] = await readJson(resolve(corpusDirectory, file))
  }
  return data
}

async function loadDraft(directory: string) {
  const data: Record<string, unknown> = {}
  for (const name of planDraftCollections) {
    data[name] = await readJson(resolve(directory, `${name}.json`))
  }
  return data
}

async function loadDraftPages(directory: string) {
  const raw = await readJson(resolve(directory, 'paginas-extraidas.json'))
  if (!Array.isArray(raw)) throw new Error('paginas-extraidas.json debe contener un arreglo.')
  const pages: Array<{ page: number; text: string }> = []
  for (const [index, value] of raw.entries()) {
    if (!value || typeof value !== 'object') {
      throw new Error(`paginas-extraidas.json[${index}] debe ser un objeto.`)
    }
    const page = 'page' in value ? value.page : undefined
    const text = 'text' in value ? value.text : undefined
    if (typeof page !== 'number' || !Number.isInteger(page) || typeof text !== 'string') {
      throw new Error(`paginas-extraidas.json[${index}] debe incluir page y text válidos.`)
    }
    pages.push({ page, text })
  }
  return pages
}

async function loadProposalPageScopes(directory: string) {
  const raw = await readJson(resolve(directory, 'extraccion-metadata.json'))
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('extraccion-metadata.json debe contener un objeto.')
  }
  const scopes = 'propuestaPaginasPorBloque' in raw ? raw.propuestaPaginasPorBloque : {}
  if (!scopes || typeof scopes !== 'object' || Array.isArray(scopes)) {
    throw new Error('propuestaPaginasPorBloque debe contener un objeto.')
  }
  const result: Record<string, number[]> = {}
  for (const [proposalId, pages] of Object.entries(scopes)) {
    if (
      !proposalId ||
      !Array.isArray(pages) ||
      pages.some((page) => typeof page !== 'number' || !Number.isInteger(page) || page < 1)
    ) {
      throw new Error(`El ámbito de páginas de ${proposalId || 'una propuesta'} es inválido.`)
    }
    result[proposalId] = pages
  }
  return result
}

async function writePromotedCorpus(
  data: Awaited<ReturnType<typeof promoteApprovedPlanDraft>>['data'],
) {
  const staged = planDraftCollections.map((name) => {
    const target = resolve(corpusDirectory, collectionFiles[name])
    const suffix = randomUUID()
    return {
      target,
      temporary: `${target}.${suffix}.tmp`,
      backup: `${target}.${suffix}.bak`,
      content: `${JSON.stringify(data[name], null, 2)}\n`,
    }
  })

  try {
    for (const item of staged) {
      await writeFile(item.temporary, item.content, { encoding: 'utf8', flag: 'wx' })
    }

    const replaced: typeof staged = []
    try {
      for (const item of staged) {
        await rename(item.target, item.backup)
        try {
          await rename(item.temporary, item.target)
          replaced.push(item)
        } catch (error) {
          await rename(item.backup, item.target)
          throw error
        }
      }
    } catch (error) {
      const rollbackErrors: string[] = []
      for (const item of replaced.reverse()) {
        try {
          await rm(item.target, { force: true })
          await rename(item.backup, item.target)
        } catch (rollbackError) {
          rollbackErrors.push(`${basename(item.target)}: ${rollbackError instanceof Error ? rollbackError.message : 'error desconocido'}`)
        }
      }
      if (rollbackErrors.length > 0) {
        throw new Error(`Falló la escritura y la reversión de archivos: ${rollbackErrors.join('; ')}`)
      }
      throw error
    }

    for (const item of staged) await rm(item.backup, { force: true })
  } finally {
    for (const item of staged) await rm(item.temporary, { force: true })
  }
}

async function main() {
  const input = parseArgs(process.argv.slice(2))
  const draftDirectory = await resolveDraftDirectory(input)
  const result = promoteApprovedPlanDraft(
    await loadCorpus(),
    await loadDraft(draftDirectory),
    await loadDraftPages(draftDirectory),
    await loadProposalPageScopes(draftDirectory),
  )
  await writeJson(
    resolve(draftDirectory, 'informe-verificaciones-promocion.json'),
    result.verificationReport,
  )
  if (result.verificationReport.proposalsVerified === 0) {
    throw new Error('Ninguna propuesta pasó la verificación automática; no se modificó el corpus.')
  }
  await writePromotedCorpus(result.data)
  console.log(JSON.stringify({
    status: 'PROMOTED',
    draftDirectory,
    addedCounts: result.addedCounts,
    verificationReport: result.verificationReport,
    destination: corpusDirectory,
    databaseChanged: false,
  }, null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido al promover el borrador.')
  process.exitCode = 1
})
