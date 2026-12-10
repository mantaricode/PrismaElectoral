import { randomUUID } from 'node:crypto'
import { readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  collectionsForScope,
  collectionFiles,
  type CorpusScope,
  type CollectionName,
} from '../src/importer/v2Schemas.js'
import {
  planDraftCollections,
  promoteApprovedPlanDraft,
} from '../src/extraction/planPromotion.js'
import { normalizeCitationText } from '../src/extraction/pdfText.js'
import { workDirectory, writeJson } from '../src/extraction/extractionSupport.js'

const corpusDirectory = fileURLToPath(new URL('../../corpus/', import.meta.url))
const draftsDirectory = resolve(workDirectory, 'drafts')

function parseArgs(args: string[]) {
  const options = new Map<string, string>()
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index]
    const value = args[index + 1]
    if (
      !['--draft', '--legacy-draft', '--origin-draft', '--scope'].includes(name ?? '') ||
      !value ||
      options.has(name!)
    ) {
      throw new Error(
        'Uso: npm run promote:plan -- --draft <borrador> [--legacy-draft <v1>] [--origin-draft <v2>] [--scope planes]',
      )
    }
    options.set(name!, value)
  }
  if (!options.has('--draft')) {
    throw new Error(
      'Uso: npm run promote:plan -- --draft <borrador> [--legacy-draft <v1>] [--origin-draft <v2>] [--scope planes]',
    )
  }
  const scopeValue = options.get('--scope') ?? 'all'
  if (scopeValue !== 'all' && scopeValue !== 'planes') {
    throw new Error('Alcance inválido. Usa --scope planes.')
  }
  const scope: CorpusScope = scopeValue
  return {
    draft: options.get('--draft')!,
    legacyDraft: options.get('--legacy-draft'),
    originDraft: options.get('--origin-draft'),
    scope,
  }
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

async function loadCorpus(scope: CorpusScope) {
  const data: Record<string, unknown> = {}
  const selectedCollections = new Set(collectionsForScope(scope))
  for (const [name, file] of Object.entries(collectionFiles) as [CollectionName, string][]) {
    if (!selectedCollections.has(name)) continue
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

async function loadLegacyBlock(directory: string) {
  const raw = await readJson(resolve(directory, 'blocks', 'block-0003.json'))
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('result' in raw) ||
    !raw.result ||
    typeof raw.result !== 'object' ||
    !('propuestas' in raw.result) ||
    !Array.isArray(raw.result.propuestas) ||
    !('pages' in raw) ||
    !Array.isArray(raw.pages) ||
    raw.pages.some((page) => typeof page !== 'number' || !Number.isInteger(page) || page < 1)
  ) {
    throw new Error('El caché v1 del bloque 3 no contiene propuestas y páginas válidas.')
  }
  return {
    proposals: raw.result.propuestas,
    pages: raw.pages,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function loadCacheSignatures(directory: string) {
  const blocksDirectory = resolve(directory, 'blocks')
  const files = await readdir(blocksDirectory)
  const signatures = new Set<string>()
  for (const file of files.filter((entry) => /^block-\d{4}\.json$/u.test(entry))) {
    const raw = await readJson(resolve(blocksDirectory, file))
    if (!isRecord(raw) || !isRecord(raw.result) || !Array.isArray(raw.result.propuestas)) continue
    for (const proposal of raw.result.propuestas) {
      if (!isRecord(proposal)) continue
      if (
        typeof proposal.pagina_pdf_inicio !== 'number' ||
        typeof proposal.cita_textual !== 'string'
      ) continue
      const citation = normalizeCitationText(proposal.cita_textual)
      signatures.add(`${proposal.pagina_pdf_inicio}\u0000${citation}`)
      signatures.add(`*\u0000${citation}`)
    }
  }
  return signatures
}

async function loadProposalOrigins(
  draftDirectory: string,
  originDirectory: string | undefined,
) {
  const [draftRaw, draftSignatures, originSignatures] = await Promise.all([
    loadDraft(draftDirectory),
    loadCacheSignatures(draftDirectory),
    originDirectory ? loadCacheSignatures(originDirectory) : Promise.resolve(new Set<string>()),
  ])
  const proposals = draftRaw.propuestas
  if (!Array.isArray(proposals)) throw new Error('propuestas.json debe contener un arreglo.')
  const origins: Record<string, 'v1' | 'v2' | 'v3' | 'v2+v3'> = {}
  for (const proposal of proposals) {
    if (!isRecord(proposal)) continue
    if (
      typeof proposal.externalId !== 'string' ||
      typeof proposal.pagina_pdf_inicio !== 'number' ||
      typeof proposal.cita_textual !== 'string'
    ) continue
    const normalizedCitation = normalizeCitationText(proposal.cita_textual)
    const signature = `${proposal.pagina_pdf_inicio}\u0000${normalizedCitation}`
    const broadSignature = `*\u0000${normalizedCitation}`
    const inV3 = draftSignatures.has(signature) || draftSignatures.has(broadSignature)
    const inV2 = originSignatures.has(signature) || originSignatures.has(broadSignature)
    origins[proposal.externalId] = inV2 && inV3
      ? 'v2+v3'
      : inV2
        ? 'v2'
        : 'v3'
  }
  return origins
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
  const args = parseArgs(process.argv.slice(2))
  const draftDirectory = await resolveDraftDirectory(args.draft)
  let batchRunExists = false
  try {
    const rawRun = await readJson(resolve(draftDirectory, 'batch-run.json'))
    batchRunExists = isRecord(rawRun)
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
  }
  try {
    const rawGate = await readJson(resolve(draftDirectory, 'batch-compuerta.json'))
    if (!isRecord(rawGate) || rawGate.status !== 'PASSED') {
      throw new Error('La compuerta del lote no pasó; el borrador no se puede promover.')
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('compuerta')) throw error
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    if (batchRunExists) {
      throw new Error('El lote no escribió una compuerta aprobada; el borrador no se puede promover.')
    }
  }
  const legacyDirectory = args.legacyDraft
    ? await resolveDraftDirectory(args.legacyDraft)
    : undefined
  const originDirectory = args.originDraft
    ? await resolveDraftDirectory(args.originDraft)
    : undefined
  const legacyBlock = legacyDirectory
    ? await loadLegacyBlock(legacyDirectory)
    : undefined
  const result = promoteApprovedPlanDraft(
    await loadCorpus(args.scope),
    await loadDraft(draftDirectory),
    await loadDraftPages(draftDirectory),
    await loadProposalPageScopes(draftDirectory),
    {
      legacyProposals: legacyBlock?.proposals,
      legacyPages: legacyBlock?.pages,
      proposalOrigins: await loadProposalOrigins(draftDirectory, originDirectory),
      scope: args.scope,
    },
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
