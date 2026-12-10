import { z } from 'zod'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../src/config.js'
import { extractPdfPages, LOW_TEXT_THRESHOLD } from '../src/extraction/pdfText.js'
import { validatePlanPartyIdentity } from '../src/extraction/partyIdentity.js'
import {
  createStablePlanRunDirectory,
  groupPages,
  planPreflight,
  planBlockCachePath,
  planPageGroupSplit,
  randomReviewSample,
  resolvePartyDocument,
  slug,
  stableId,
  toDocumentRelativePath,
  writeJson,
} from '../src/extraction/extractionSupport.js'
import { findPlanPeriod } from '../src/extraction/planPeriod.js'
import {
  resolveCitationPage,
  verifyPlanProposal,
} from '../src/extraction/planVerification.js'
import {
  buildPlanPrompts,
  PLAN_PROMPT_VERSION,
  planProposalSchema,
  planProposalsResponseSchema,
} from '../src/extraction/planPrompt.js'
import { catalogTopicByName } from '../src/importer/topicCatalog.js'
import { createPlanDraftTopicRecords } from '../src/extraction/planDraftTopics.js'
import { parsePlanProposalsResponse } from '../src/extraction/planResponseParser.js'
import { inspectBatchPartyIdentity } from '../src/extraction/planBatch.js'
import { mergePlanProposals } from '../src/extraction/planProposalMerge.js'
import {
  maxRequestsWithRecursiveSplits,
  requestPlanChunkWithSplitting,
} from '../src/extraction/planBlockSplitting.js'
import {
  MAX_BLOCK_REQUESTS,
  PLAN_REQUEST_RETRY_BUDGET,
  requestValidatedJson,
} from '../src/extraction/aiJson.js'
import {
  parseBlockSelection,
  readPlanBlockCache,
  writePlanBlockCache,
  type PlanBlockCache,
} from '../src/extraction/planResume.js'

const BASE_PROMPT_VERSION = 'plan-proposals-v3'
const EXPECTED_PLAN_RESPONSE_FORMAT = JSON.stringify({
  propuestas: [{
    titulo_corto: 'string',
    resumen_conciso: 'string',
    cita_textual: 'texto literal',
    pagina_pdf_inicio: 1,
    seccion_documento: null,
    meta_texto: null,
    temas: [{
      dimension: 'SOCIAL',
      nombre: 'string',
      principal: true,
    }],
    acciones: [],
    indicadores: [{ nombre: 'string', valor_meta: null, anio_objetivo: null }],
    tiene_meta: false,
    tiene_plazo: false,
    tiene_presupuesto: false,
    tiene_responsable: false,
  }],
})

const responseSchema = planProposalsResponseSchema
const userConfirmedPartyId = 'partido:renovacion-popular'
const userConfirmationNote =
  'identificado por el usuario: la carátula muestra solo un logotipo sin el nombre del partido y el nombre no aparece en el texto; confirmación del usuario'
const knownPartiesSchema = z.array(z.object({
  externalId: z.string(),
  nombre_oficial: z.string(),
}))
const corpusDirectory = fileURLToPath(new URL('../../corpus/', import.meta.url))

type ProposalDraft = z.infer<typeof planProposalSchema>

function parseArgs(args: string[]) {
  const parsed = new Map<string, string>()
  let confirmed = false
  let partyConfirmed = false
  let batchIdentity = false
  for (let index = 0; index < args.length;) {
    const key = args[index]
    if (key === '--yes') {
      if (confirmed) throw new Error('No repitas la opción --yes.')
      confirmed = true
      index += 1
      continue
    }
    if (key === '--confirm-party') {
      if (partyConfirmed) throw new Error('No repitas la opción --confirm-party.')
      partyConfirmed = true
      index += 1
      continue
    }
    if (key === '--batch-identity') {
      if (batchIdentity) throw new Error('No repitas la opción --batch-identity.')
      batchIdentity = true
      index += 1
      continue
    }
    const value = args[index + 1]
    if (
      !key?.startsWith('--') ||
      !['--pdf', '--party-id', '--source-id', '--model', '--blocks', '--max-calls'].includes(key) ||
      !value ||
      value.startsWith('--') ||
      parsed.has(key)
    ) {
      throw new Error('Uso: npm run extract:plan -- --pdf <archivo.pdf> --party-id partido:slug [--source-id fuente:slug] [--model nombre] [--blocks 1,3] [--max-calls entero] [--confirm-party | --batch-identity] [--yes]')
    }
    parsed.set(key, value)
    index += 2
  }
  const pdf = parsed.get('--pdf')
  const partyId = parsed.get('--party-id')
  const sourceId = parsed.get('--source-id')
  const model = parsed.get('--model')?.trim() || config.AI_MODEL
  const blocks = parsed.get('--blocks')
  const maxCallsValue = parsed.get('--max-calls')
  const maxCalls = maxCallsValue === undefined ? undefined : Number(maxCallsValue)
  if (!partyId || !/^partido:[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(partyId)) {
    throw new Error('Se requiere --party-id partido:slug; --pdf es opcional y debe estar dentro de corpus/documents/planes/.')
  }
  if (sourceId && !/^fuente:[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(sourceId)) {
    throw new Error('--source-id debe usar un identificador externo fuente:slug.')
  }
  if (!model) throw new Error('--model no puede estar vacío.')
  if (maxCalls !== undefined && (!Number.isSafeInteger(maxCalls) || maxCalls < 1)) {
    throw new Error('--max-calls debe ser un entero positivo.')
  }
  if (batchIdentity && partyConfirmed) {
    throw new Error('--batch-identity y --confirm-party no se pueden usar juntos.')
  }
  return { pdf, partyId, sourceId, model, blocks, maxCalls, confirmed, partyConfirmed, batchIdentity }
}

async function countLoggedCalls(path: string) {
  try {
    return (await readFile(path, 'utf8')).split(/\r?\n/u).filter(Boolean).length
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return 0
    throw error
  }
}

function extractionSummary(
  report: ReturnType<typeof planPreflight>,
  metadata: Record<string, unknown>,
  rejected: Array<Record<string, unknown>>,
  proposalsExtracted: number,
  proposalsVerified: number,
  callsMade: number,
  pagesSearched: number[],
  pagesNotProcessed: number[],
  pagesWithoutProposals: number[],
  pagesWithoutProposalsDetails: Array<Record<string, unknown>>,
  outputGenerated: boolean,
) {
  const rejectedProposals = rejected.filter((item) => typeof item.titulo === 'string')
  const rejectedBlocks = rejected.filter((item) =>
    typeof item.bloque === 'number' && typeof item.titulo !== 'string')
  const otherRejections = rejected.filter((item) =>
    typeof item.bloque !== 'number' && typeof item.titulo !== 'string')
  return {
    ...metadata,
    archivo: report.fileName,
    paginasNumeradasPor: report.paginasNumeradasPor,
    totalPaginas: report.totalPages,
    paginasSinTexto: report.possibleScanCount,
    paginasSinTextoDetalle: report.possibleScanPages,
    bloques: report.bloques,
    llamadasMaximas: report.llamadasMaximas,
    llamadasRealizadas: callsMade,
    propuestasExtraidas: proposalsExtracted,
    propuestasVerificadasAutomaticamente: proposalsVerified,
    propuestasNoVerificadas: proposalsExtracted - proposalsVerified,
    cantidadPropuestasRechazadas: rejectedProposals.length,
    propuestasRechazadas: rejectedProposals,
    rechazosDeBloque: rejectedBlocks,
    rechazosAdicionales: otherRejections,
    paginasBuscadasPeriodo: pagesSearched,
    paginasNoProcesadas: pagesNotProcessed,
    paginasDeContenidoSinPropuestas: pagesWithoutProposals,
    paginasSinPropuestasDetalle: pagesWithoutProposalsDetails,
    jsonGenerado: outputGenerated,
  }
}

async function newLogHasStatus(path: string, status: number, previousCount: number) {
  try {
    const lines = (await readFile(path, 'utf8')).split(/\r?\n/u).filter(Boolean)
    return lines.slice(previousCount).some((line) => {
      const entry: unknown = JSON.parse(line)
      return typeof entry === 'object' && entry !== null && 'status' in entry &&
        entry.status === status
    })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false
    throw error
  }
}

async function loadBlockCache(
  runDirectory: string,
  block: number,
  group: ReturnType<typeof groupPages>[number],
  pdfSha256: string,
  model: string,
  promptVersion = PLAN_PROMPT_VERSION,
) {
  const cached = await readPlanBlockCache<unknown>(
    planBlockCachePath(runDirectory, block),
    {
      model,
      promptVersion,
      pdfSha256,
      block,
      pages: group.map(({ page }) => page),
    },
  )
  if (!cached) return null
  const parsed = responseSchema.safeParse(cached.result)
  if (!parsed.success) {
    throw new Error(`El cache del bloque ${block} no cumple el esquema actual.`)
  }
  return parsed.data
}

async function main() {
  const { pdf, partyId, sourceId, model, blocks, maxCalls, confirmed, partyConfirmed, batchIdentity } =
    parseArgs(process.argv.slice(2))
  if (partyConfirmed && partyId !== userConfirmedPartyId) {
    throw new Error(`--confirm-party está autorizado únicamente para ${userConfirmedPartyId}.`)
  }
  const document = await resolvePartyDocument('planes', partyId, pdf)
  const extractedPages = await extractPdfPages(document.path)
  const knownParties = knownPartiesSchema.parse(
    JSON.parse(await readFile(resolve(corpusDirectory, 'partidos.json'), 'utf8')),
  )
  const batchIdentityInspection = batchIdentity
    ? inspectBatchPartyIdentity(extractedPages, partyId, knownParties)
    : null
  if (batchIdentityInspection && !batchIdentityInspection.accepted) {
    throw new Error(batchIdentityInspection.reason ?? 'La identidad textual del partido no pasó la revisión de lote.')
  }
  const partyIdentity = batchIdentityInspection
    ? {
      estado: 'identificado_textualmente' as const,
      partidoId: partyId,
      menciones: batchIdentityInspection.mentionedPages.map((pagina) => ({
        pagina,
        contexto: `${batchIdentityInspection.targetMentions} menciones fuera de carátula`,
      })),
      nota: null,
    }
    : validatePlanPartyIdentity(extractedPages, partyId, knownParties, partyConfirmed)
  const finalPartyIdentity = partyConfirmed
    ? { ...partyIdentity, nota: userConfirmationNote }
    : partyIdentity
  const periodEvidence = findPlanPeriod(extractedPages)
  const pages = partyConfirmed
    ? extractedPages.map((page) => page.page === 1
      ? { ...page, text: '', characterCount: 0, possibleScan: true }
      : page)
    : extractedPages
  const pageGroupSplit = planPageGroupSplit(partyId)
  const pageGroups = groupPages(pages, 5, pageGroupSplit)
  if (partyId === 'partido:progresemos' &&
      (pageGroups[11]?.map(({ page }) => page).join(',') !== '59,60,61' ||
       pageGroups[12]?.map(({ page }) => page).join(',') !== '62,63')) {
    throw new Error('El bloque 12 de Progresemos no corresponde a las páginas 59-63 esperadas.')
  }
  const selectedBlockNumbers = parseBlockSelection(blocks, pageGroups.length)
  const maxRequestsPerBlock = pageGroups.reduce(
    (maximum, group) => Math.max(
      maximum,
      maxRequestsWithRecursiveSplits(group.length, MAX_BLOCK_REQUESTS),
    ),
    0,
  )
  const { digest: pdfSha256, directory: runDirectory } = await createStablePlanRunDirectory(
    partyId,
    document.path,
    model,
    PLAN_PROMPT_VERSION,
  )
  const { directory: previousRunDirectory } = await createStablePlanRunDirectory(
    partyId,
    document.path,
    model,
    BASE_PROMPT_VERSION,
  )
  const cachedResults = new Map<number, z.infer<typeof responseSchema>>()
  const previousResults = new Map<number, z.infer<typeof responseSchema>>()
  const blockPromptVersions = new Map<number, string>()
  for (const [index, group] of pageGroups.entries()) {
    const blockNumber = index + 1
    if (pageGroupSplit && blockNumber >= pageGroupSplit.block) continue
    const current = await loadBlockCache(
      runDirectory,
      blockNumber,
      group,
      pdfSha256,
      model,
      PLAN_PROMPT_VERSION,
    )
    if (current) {
      cachedResults.set(blockNumber, current)
      blockPromptVersions.set(blockNumber, PLAN_PROMPT_VERSION)
    }

    const previous = await loadBlockCache(
      previousRunDirectory,
      blockNumber,
      group,
      pdfSha256,
      model,
      BASE_PROMPT_VERSION,
    )
    if (previous) {
      previousResults.set(blockNumber, previous)
      if (!current && !selectedBlockNumbers.includes(blockNumber)) {
        cachedResults.set(blockNumber, previous)
        blockPromptVersions.set(blockNumber, BASE_PROMPT_VERSION)
      }
    }
  }

  const report = planPreflight(
    pages,
    document.fileName,
    maxRequestsPerBlock,
    selectedBlockNumbers,
    pageGroupSplit,
  )
  const selectedBlocks = report.bloquesSeleccionados.map((block) => {
    const group = pageGroups[block.bloque - 1]!
    const prompts = buildPlanPrompts(group)
    return {
      ...block,
      caracteresPromptSistema: prompts.systemPrompt.length,
      caracteresPromptUsuario: prompts.userPrompt.length,
      caracteresEnviados: prompts.systemPrompt.length + prompts.userPrompt.length,
      cacheDisponible: cachedResults.has(block.bloque),
      llamadasMaximas: cachedResults.has(block.bloque) ? 0 : maxRequestsPerBlock,
      presupuestoMaximoPorSolicitud: PLAN_REQUEST_RETRY_BUDGET,
    }
  })
  const uncachedSelections = selectedBlocks.filter(({ cacheDisponible }) => !cacheDisponible).length
  const llamadasMaximasSinLimiteGlobal = report.stopped
    ? 0
    : uncachedSelections * maxRequestsPerBlock
  const preflight = {
    ...report,
    modelo: model,
    fecha: new Date().toISOString(),
    versionPrompt: PLAN_PROMPT_VERSION,
    periodoFuente: periodEvidence,
    identidadPartido: finalPartyIdentity,
    limiteLlamadas: maxCalls ?? null,
    directorioBorrador: runDirectory,
    bloquesSeleccionados: selectedBlocks,
    bloquesCacheadosSeleccionados: selectedBlocks
      .filter(({ cacheDisponible }) => cacheDisponible)
      .map(({ bloque }) => bloque),
    presupuestoMaximoPorSolicitud: PLAN_REQUEST_RETRY_BUDGET,
    llamadasMaximasSinLimiteGlobal,
    llamadasMaximas: Math.min(
      llamadasMaximasSinLimiteGlobal,
      maxCalls ?? Number.MAX_SAFE_INTEGER,
    ),
  }
  if (!confirmed) {
    console.log(JSON.stringify({
      ...preflight,
      confirmacionRequerida: 'Vuelve a ejecutar el mismo comando con --yes para autorizar las llamadas a IA.',
      extraccionIniciada: false,
    }, null, 2))
    return
  }

  const extractionDate = new Date().toISOString()
  const metadata = {
    modelo: model,
    fechaExtraccion: extractionDate,
    versionPrompt: PLAN_PROMPT_VERSION,
    archivo: document.fileName,
    pdfSha256,
    bloquesSolicitados: selectedBlockNumbers,
    bloquesProcesadosEnEstaEjecucion: [] as number[],
    bloquesReutilizadosEnEstaEjecucion: [...cachedResults.keys()],
    bloquesReutilizadosDesde: Object.fromEntries([...blockPromptVersions.entries()]),
    versionPromptPorBloque: Object.fromEntries([...blockPromptVersions.entries()]),
    bloquesFusionados: [] as Array<Record<string, unknown>>,
    limiteLlamadas: maxCalls ?? null,
    llamadasRealizadasEnEstaEjecucion: 0,
    presupuestoMaximoPorSolicitud: PLAN_REQUEST_RETRY_BUDGET,
    periodoFuente: periodEvidence,
    identidadPartido: finalPartyIdentity,
  }
  await mkdir(runDirectory, { recursive: true })
  await writeJson(resolve(runDirectory, 'paginas-extraidas.json'), pages)
  await writeJson(resolve(runDirectory, 'informe-escaneos.json'), {
    ...preflight,
    umbralCaracteres: LOW_TEXT_THRESHOLD,
  })

  const rawLog = resolve(runDirectory, 'respuestas-ia.jsonl')
  const rejected: Array<Record<string, unknown>> = []
  let apiCallsStarted = 0
  const blockSplits: Array<{
    bloque: number
    paginas: number[]
    mitades: [number[], number[]]
  }> = []

  let blockFailed = false
  if (report.stopped) {
    rejected.push({
      archivo: document.fileName,
      motivo: `Se detuvo: ${report.possibleScanCount}/${report.totalPages} páginas son POSIBLE ESCANEO (más del 20 %).`,
    })
  } else {
    for (const blockNumber of selectedBlockNumbers) {
      if (cachedResults.has(blockNumber)) continue
      const group = pageGroups[blockNumber - 1]!
      if (maxCalls !== undefined && apiCallsStarted >= maxCalls) {
        rejected.push({
          bloque: blockNumber,
          paginas: group.map(({ page }) => page),
          motivo: `NO PROCESADA: se agotó el límite de ${maxCalls} llamadas.`,
        })
        blockFailed = true
        continue
      }
      const previousBlockCalls = await countLoggedCalls(rawLog)
      try {
        let result = await requestPlanChunkWithSplitting(
          group,
          async (chunk) => requestValidatedJson({
            schema: responseSchema,
            parseContent: parsePlanProposalsResponse,
            expectedFormat: EXPECTED_PLAN_RESPONSE_FORMAT,
            model,
            rawLogPath: rawLog,
            onRequest: () => {
              if (maxCalls !== undefined && apiCallsStarted >= maxCalls) {
                throw new Error(`Se alcanzó el límite global de ${maxCalls} llamadas --max-calls.`)
              }
              apiCallsStarted += 1
            },
            auditContext: {
              archivo: document.fileName,
              bloque: blockNumber,
              paginas: chunk.map(({ page }) => page).join(','),
              versionPrompt: PLAN_PROMPT_VERSION,
            },
            ...buildPlanPrompts(chunk),
          }),
          (parts) => ({ propuestas: parts.flatMap(({ propuestas }) => propuestas) }),
          (parent, left, right) => {
            blockSplits.push({
              bloque: blockNumber,
              paginas: parent.map(({ page }) => page),
              mitades: [
                left.map(({ page }) => page),
                right.map(({ page }) => page),
              ],
            })
          },
        )
        const previous = previousResults.get(blockNumber)
        if (previous) {
          const merged = mergePlanProposals(result.propuestas, previous.propuestas)
          result = { propuestas: merged.proposals }
        }
        await writePlanBlockCache(planBlockCachePath(runDirectory, blockNumber), {
          model,
          promptVersion: PLAN_PROMPT_VERSION,
          pdfSha256,
          block: blockNumber,
          pages: group.map(({ page }) => page),
          completedAt: new Date().toISOString(),
          result,
        })
        cachedResults.set(blockNumber, result)
        metadata.bloquesProcesadosEnEstaEjecucion.push(blockNumber)
        blockPromptVersions.set(blockNumber, PLAN_PROMPT_VERSION)
      } catch (error) {
        rejected.push({
          bloque: blockNumber,
          paginas: group.map(({ page }) => page),
          motivo: error instanceof Error ? error.message : 'Bloque rechazado.',
        })
        blockFailed = true
        if (await newLogHasStatus(rawLog, 429, previousBlockCalls)) break
      }
    }
  }

  const completedBlocks = [...cachedResults.keys()].sort((left, right) => left - right)
  const completedBlockSet = new Set(completedBlocks)
  const unprocessedBlocks = pageGroups
    .map((group, index) => ({ block: index + 1, pages: group }))
    .filter(({ block }) => !completedBlockSet.has(block))
  const pagesNotProcessed = unprocessedBlocks.flatMap(({ pages: group }) =>
    group.map(({ page }) => page))
  const proposalMerges = completedBlocks.flatMap((blockNumber) => {
    const current = cachedResults.get(blockNumber)
    const previous = previousResults.get(blockNumber)
    if (!current || !previous || blockPromptVersions.get(blockNumber) !== PLAN_PROMPT_VERSION) {
      return []
    }
    const merged = mergePlanProposals(current.propuestas, previous.propuestas)
    return [{
      bloque: blockNumber,
      versionAnterior: BASE_PROMPT_VERSION,
      versionActual: PLAN_PROMPT_VERSION,
      propuestasEnCacheAnterior: previous.propuestas.length,
      propuestasEnCacheActual: current.propuestas.length,
      coincidenciasPorPaginaYCita: current.propuestas.length +
        previous.propuestas.length - merged.proposals.length,
      propuestasFusionadas: merged.proposals.length,
      propuestasNuevasRespectoAnterior: merged.proposals.length - previous.propuestas.length,
    }]
  })
  const allBlocksCompleted = pageGroups.length > 0 &&
    completedBlocks.length === pageGroups.length
  const extracted: Array<{ block: number; proposal: ProposalDraft }> = []
  const pagesSearched: number[] = []
  const pagesWithoutProposals: number[] = []
  const blockProposalPages = new Map<number, Set<number>>()

  for (const blockNumber of completedBlocks) {
    const group = pageGroups[blockNumber - 1]!
    const result = cachedResults.get(blockNumber)!
    pagesSearched.push(...group.map(({ page }) => page))
    blockProposalPages.set(blockNumber, new Set())
    for (const proposal of result.propuestas) {
      extracted.push({ block: blockNumber, proposal })
    }
  }

  const shouldGenerateDrafts = allBlocksCompleted && !report.stopped
  const pageTextByNumber = new Map(pages.map(({ page, text }) => [page, text]))
  const proposalIds = new Set<string>()
  const evaluatedProposals: Array<{
    block: number
    proposal: ProposalDraft
    proposalId: string
    verified: boolean
    verification: 'AUTOMATICA' | null
    pageCorrected: boolean
    originalPage: number
  }> = []
  const pageCorrections: Array<{
    block: number
    title: string
    originalPage: number
    correctedPage: number
  }> = []
  for (const { block, proposal } of extracted) {
    const blockEvidence = pageGroups[block - 1]!
    const pageResolution = resolveCitationPage(
      proposal.cita_textual,
      proposal.pagina_pdf_inicio,
      blockEvidence.map(({ page, text }) => ({ page, text })),
    )
    const corrected = pageResolution.status === 'CORRECTED'
    const resolvedProposal = pageResolution.status === 'CORRECTED'
      ? { ...proposal, pagina_pdf_inicio: pageResolution.page }
      : proposal
    if (pageResolution.status === 'CORRECTED') {
      pageCorrections.push({
        block,
        title: proposal.titulo_corto,
        originalPage: proposal.pagina_pdf_inicio,
        correctedPage: pageResolution.page,
      })
    }
    blockProposalPages.get(block)!.add(resolvedProposal.pagina_pdf_inicio)
    const proposalId = stableId(
      `propuesta:${partyId.slice('partido:'.length)}:${resolvedProposal.pagina_pdf_inicio}`,
      resolvedProposal.cita_textual,
    )
    if (proposalIds.has(proposalId)) {
      rejected.push({
        bloque: block,
        titulo: resolvedProposal.titulo_corto,
        pagina: resolvedProposal.pagina_pdf_inicio,
        motivo: 'Propuesta duplicada entre bloques por página y cita.',
      })
      continue
    }
    proposalIds.add(proposalId)

    const blockPages = new Set(pageGroups[block - 1]!.map(({ page }) => page))
    const resolvedPageText = pageResolution.page === null
      ? undefined
      : pageTextByNumber.get(pageResolution.page)
    const verification = verifyPlanProposal(
      resolvedProposal,
      resolvedPageText,
    )
    const reasons = [...verification.reasons]
    if (pageResolution.status === 'AMBIGUOUS') {
      reasons.push(`La cita aparece en varias páginas del bloque (${pageResolution.matchingPages.join(', ')}); no se corrigió la página.`)
    }
    if (!blockPages.has(resolvedProposal.pagina_pdf_inicio)) {
      reasons.push('La propuesta cita una página fuera de su bloque.')
    }
    const verified = reasons.length === 0
    if (!verified) {
      rejected.push({
        bloque: block,
        titulo: resolvedProposal.titulo_corto,
        pagina: resolvedProposal.pagina_pdf_inicio,
        motivo: [
          corrected
            ? `Página corregida de ${proposal.pagina_pdf_inicio} a ${resolvedProposal.pagina_pdf_inicio}.`
            : '',
          reasons.join(' '),
        ].filter(Boolean).join(' '),
      })
    }
    evaluatedProposals.push({
      block,
      proposal: verification.proposal,
      proposalId,
      verified,
      verification: verified ? 'AUTOMATICA' : null,
      pageCorrected: corrected,
      originalPage: proposal.pagina_pdf_inicio,
    })
  }

  for (const block of completedBlocks) {
    const group = pageGroups[block - 1]!
    const proposedPages = blockProposalPages.get(block)!
    pagesWithoutProposals.push(
      ...group.filter(({ page }) => !proposedPages.has(page)).map(({ page }) => page),
    )
  }
  const pagesWithoutProposalsDetails: Array<Record<string, unknown>> =
    pagesWithoutProposals.map((page) => {
    const text = pageTextByNumber.get(page) ?? ''
    const hasMetasHeading = /metas\s*\(\s*2026\s*[-–—]\s*2031\s*\)/iu.test(text)
    const hasGovernmentProposalsPhrase = /propuestas\s+de\s+gobierno/iu.test(text)
    const possibleOmission = hasMetasHeading || hasGovernmentProposalsPhrase
    return {
      pagina: page,
      contieneEncabezadoMetas2026_2031: hasMetasHeading,
      contieneFrasePropuestasDeGobierno: hasGovernmentProposalsPhrase,
      estado: possibleOmission ? 'POSIBLE OMISIÓN' : 'SIN INDICIO',
    }
    })
  pagesWithoutProposalsDetails.push(...unprocessedBlocks.flatMap(({ block, pages: group }) =>
    group.map(({ page }) => ({
      pagina: page,
      bloque: block,
      estado: 'NO PROCESADA',
      posibleOmission: true,
    }))))

  const partySlug = partyId.slice('partido:'.length)
  const topicRecords = new Map(
    createPlanDraftTopicRecords().map((topic) => [topic.externalId, topic]),
  )
  const proposalRecords: Record<string, unknown>[] = []
  const topicRelations: Record<string, unknown>[] = []
  const actionRecords: Record<string, unknown>[] = []
  const indicatorRecords: Record<string, unknown>[] = []
  if (shouldGenerateDrafts) {
    const period = periodEvidence.periodo
    const planId = `plan:${partySlug}:${slug(period)}`
    for (const { proposal, proposalId, verified, verification } of evaluatedProposals) {
      proposalRecords.push({
        externalId: proposalId,
        plan_ref: planId,
        titulo_corto: proposal.titulo_corto,
        resumen_conciso: proposal.resumen_conciso,
        cita_textual: proposal.cita_textual,
        seccion_documento: proposal.seccion_documento,
        pagina_pdf_inicio: proposal.pagina_pdf_inicio,
        meta_texto: proposal.meta_texto,
        tiene_meta: proposal.tiene_meta,
        tiene_plazo: proposal.tiene_plazo,
        tiene_presupuesto: proposal.tiene_presupuesto,
        tiene_responsable: proposal.tiene_responsable,
        verificada: verified,
        verificacion: verification,
      })
      for (const topic of proposal.temas) {
        const catalogTopic = catalogTopicByName(topic.dimension, topic.nombre)
        if (!catalogTopic) {
          throw new Error(`El tema ${topic.nombre} no pertenece al catálogo fijo.`)
        }
        const topicId = catalogTopic.externalId
        topicRecords.set(topicId, {
          externalId: topicId,
          dimension: catalogTopic.dimension,
          nombre: catalogTopic.nombre,
        })
        topicRelations.push({
          externalId: `propuesta-tema:${proposalId}:${topicId}`,
          propuesta_ref: proposalId,
          tema_ref: topicId,
          es_principal: topic.principal,
        })
      }
      proposal.acciones.forEach((description, actionIndex) => {
        actionRecords.push({
          externalId: `propuesta-accion:${proposalId}:${actionIndex + 1}`,
          propuesta_ref: proposalId,
          orden: actionIndex + 1,
          descripcion: description,
        })
      })
      proposal.indicadores.forEach((indicator, indicatorIndex) => {
        indicatorRecords.push({
          externalId: `propuesta-indicador:${proposalId}:${indicatorIndex + 1}`,
          propuesta_ref: proposalId,
          ...indicator,
        })
      })
    }
    const planRecord = {
      externalId: planId,
      partido_ref: partyId,
      periodo: period,
      url_pdf: toDocumentRelativePath('planes', document.fileName),
      total_paginas: pages.length,
      fuente_ref: sourceId ?? null,
    }
    const drafts: Record<string, unknown> = {
      planes_gobierno: [planRecord],
      propuestas: proposalRecords,
      temas: [...topicRecords.values()],
      propuesta_tema: topicRelations,
      propuesta_acciones: actionRecords,
      propuesta_indicadores: indicatorRecords,
    }
    for (const [name, records] of Object.entries(drafts)) {
      await writeJson(resolve(runDirectory, `${name}.json`), records)
    }
  }

  metadata.bloquesReutilizadosEnEstaEjecucion = metadata.bloquesReutilizadosEnEstaEjecucion
    .filter((block) => !metadata.bloquesProcesadosEnEstaEjecucion.includes(block))
  const finalMetadata: Record<string, unknown> = {
    ...metadata,
    bloquesFusionados: proposalMerges,
    versionPromptPorBloque: Object.fromEntries([...blockPromptVersions.entries()]),
    bloquesReutilizadosDesde: Object.fromEntries([...blockPromptVersions.entries()]
      .filter(([block]) => !metadata.bloquesProcesadosEnEstaEjecucion.includes(block))),
    llamadasRealizadasEnEstaEjecucion: apiCallsStarted,
    bloquesDivididosPorTruncamiento: blockSplits,
    bloquesProcesados: completedBlocks,
    bloquesNoProcesados: unprocessedBlocks.map(({ block, pages: group }) => ({
      bloque: block,
      paginas: group.map(({ page }) => page),
      estado: 'NO PROCESADA',
    })),
    bloquesPendientes: pageGroups
      .map((_, index) => index + 1)
      .filter((block) => !completedBlocks.includes(block)),
    propuestaPaginasPorBloque: Object.fromEntries(evaluatedProposals.map(({ block, proposalId }) => [
      proposalId,
      pageGroups[block - 1]!.map(({ page }) => page),
    ])),
  }
  const blockDetails = completedBlocks.map((block) => {
    const group = pageGroups[block - 1]!
    const blockProposals = evaluatedProposals.filter((item) => item.block === block)
    return {
      bloque: block,
      paginas: group.map(({ page }) => page),
      propuestasExtraidas: cachedResults.get(block)!.propuestas.length,
      propuestasVerificadasAutomaticamente: blockProposals.filter(({ verified }) => verified).length,
      propuestasNoVerificadas: blockProposals.filter(({ verified }) => !verified).length,
      paginasDeContenidoSinPropuestas: group
        .filter(({ page }) => !blockProposalPages.get(block)!.has(page))
        .map(({ page }) => page),
      paginasSinPropuestasDetalle: pagesWithoutProposalsDetails.filter((item) =>
        group.some(({ page }) => page === item.pagina)),
      propuestasConPaginaCorregida: pageCorrections
        .filter(({ block: correctionBlock }) => correctionBlock === block)
        .map(({ title, originalPage, correctedPage }) => ({
          titulo: title,
          paginaOriginal: originalPage,
          paginaCorregida: correctedPage,
          motivo: 'página corregida',
        })),
      divisionesPorTruncamiento: blockSplits.filter(({ bloque }) => bloque === block),
    }
  })
  finalMetadata.bloquesDetalle = blockDetails
  await writeJson(resolve(runDirectory, 'extraccion-metadata.json'), finalMetadata)
  await writeJson(resolve(runDirectory, 'informe-rechazos.json'), rejected)
  const callsMade = await countLoggedCalls(rawLog)
  const summary = extractionSummary(
    report,
    finalMetadata,
    rejected,
    extracted.length,
    evaluatedProposals.filter(({ verified }) => verified).length,
    callsMade,
    pagesSearched,
    pagesNotProcessed,
    pagesWithoutProposals,
    pagesWithoutProposalsDetails,
    shouldGenerateDrafts,
  )
  summary.llamadasMaximas = Math.min(summary.llamadasMaximas, maxCalls ?? summary.llamadasMaximas)
  const revisionReport = {
    ...summary,
    umbralCaracteres: LOW_TEXT_THRESHOLD,
    periodoFuente: periodEvidence,
    bloquesDetalle: blockDetails,
    propuestasNoVerificadasDetalle: rejected.filter((item) => typeof item.titulo === 'string'),
    propuestasConPaginaCorregida: pageCorrections.map(({
      block,
      title,
      originalPage,
      correctedPage,
    }) => ({
      bloque: block,
      titulo: title,
      paginaOriginal: originalPage,
      paginaCorregida: correctedPage,
      motivo: 'página corregida',
    })),
    sampleForManualReview: shouldGenerateDrafts
      ? randomReviewSample(proposalRecords)
      : [],
  }
  await writeJson(resolve(runDirectory, 'informe-revision.json'), revisionReport)

  console.log(JSON.stringify({
    ...summary,
    llamadasEstaEjecucion: apiCallsStarted,
    directorioBorrador: runDirectory,
    extraccionIniciada: true,
  }, null, 2))
  if (report.stopped || blockFailed || (allBlocksCompleted && !shouldGenerateDrafts)) {
    process.exitCode = 1
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido en extracción de plan.')
  process.exitCode = 1
})
