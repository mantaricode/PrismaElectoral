import { spawn } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { extractPdfPages } from '../src/extraction/pdfText.js'
import {
  createStablePlanRunDirectory,
  groupPages,
  planPreflight,
  planBlockCachePath,
  resolvePartyDocument,
  writeJson,
} from '../src/extraction/extractionSupport.js'
import { findPlanPeriod } from '../src/extraction/planPeriod.js'
import { PLAN_PROMPT_VERSION } from '../src/extraction/planPrompt.js'
import {
  MAX_BLOCK_REQUESTS,
  PLAN_REQUEST_RETRY_BUDGET,
} from '../src/extraction/aiJson.js'
import { readPlanBlockCache } from '../src/extraction/planResume.js'
import {
  evaluatePlanQualityGate,
  inspectBatchPartyIdentity,
  matchPlanParty,
  type BatchParty,
} from '../src/extraction/planBatch.js'

const backendDirectory = fileURLToPath(new URL('../', import.meta.url))
const corpusDirectory = resolve(backendDirectory, '..', 'corpus')
const plansDirectory = resolve(corpusDirectory, 'documents', 'planes')
const draftsDirectory = resolve(backendDirectory, '.work', 'pdf-extraction', 'drafts')
const excludedPartyIds = new Set(['partido:peru-libre', 'partido:sicreo'])
const partySchema = z.array(z.object({
  externalId: z.string(),
  nombre_oficial: z.string(),
}))
const modelDefault = 'gemini-3.5-flash-lite'

type Options = {
  approvedPartyIds: string[]
  maxCalls: number | null
  model: string
  confirmed: boolean
}

function parseArgs(args: string[]): Options {
  const values = new Map<string, string>()
  let confirmed = false
  for (let index = 0; index < args.length;) {
    const key = args[index]
    if (key === '--yes') {
      if (confirmed) throw new Error('No repitas la opción --yes.')
      confirmed = true
      index += 1
      continue
    }
    const value = args[index + 1]
    if (
      !key?.startsWith('--') ||
      !['--party-ids', '--max-calls', '--model'].includes(key) ||
      !value ||
      value.startsWith('--') ||
      values.has(key)
    ) {
      throw new Error('Uso: npm run extract:plans [--party-ids partido:uno,partido:dos --max-calls N --model nombre --yes]')
    }
    values.set(key, value)
    index += 2
  }
  const approvedPartyIds = values.get('--party-ids')?.split(',').map((item) => item.trim()).filter(Boolean) ?? []
  if (new Set(approvedPartyIds).size !== approvedPartyIds.length) {
    throw new Error('--party-ids no puede repetir identificadores.')
  }
  const maxCallsValue = values.get('--max-calls')
  const maxCalls = maxCallsValue === undefined ? null : Number(maxCallsValue)
  if (maxCalls !== null && (!Number.isSafeInteger(maxCalls) || maxCalls < 1)) {
    throw new Error('--max-calls debe ser un entero positivo.')
  }
  if (confirmed && (approvedPartyIds.length === 0 || maxCalls === null)) {
    throw new Error('--yes requiere --party-ids explícitos y --max-calls.')
  }
  if (approvedPartyIds.length > 0 && !confirmed) {
    throw new Error('--party-ids solo se ejecuta con --yes; sin --yes el modo es preflight y no llama a la IA.')
  }
  const model = values.get('--model')?.trim() || modelDefault
  if (!model) throw new Error('--model no puede estar vacío.')
  return { approvedPartyIds, maxCalls, model, confirmed }
}

async function loadParties() {
  return partySchema.parse(JSON.parse(
    await readFile(resolve(corpusDirectory, 'partidos.json'), 'utf8'),
  )) as BatchParty[]
}

async function countLoggedCalls(path: string) {
  try {
    return (await readFile(path, 'utf8')).split(/\r?\n/u).filter(Boolean).length
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return 0
    throw error
  }
}

function runExtractor(args: string[]) {
  const tsxCli = resolve(backendDirectory, 'node_modules', 'tsx', 'dist', 'cli.mjs')
  const script = resolve(backendDirectory, 'scripts', 'extraer-plan.ts')
  return new Promise<{ exitCode: number | null; stdout: string; stderr: string }>((resolveRun, reject) => {
    const child = spawn(process.execPath, [tsxCli, script, ...args], {
      cwd: backendDirectory,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk })
    child.once('error', reject)
    child.once('close', (exitCode) => resolveRun({ exitCode, stdout, stderr }))
  })
}

async function inspectDocuments(parties: readonly BatchParty[], model: string) {
  const fileNames = (await readdir(plansDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && /\.pdf$/iu.test(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right, 'es'))
  const partyToFiles = new Map<string, string[]>()
  const records = []
  for (const fileName of fileNames) {
    const matches = matchPlanParty(fileName, parties)
    if (matches.length !== 1) {
      records.push({
        fileName,
        estado: matches.length === 0 ? 'SIN PARTIDO' : 'AMBIGUO',
        candidatos: matches.map(({ party }) => party.externalId),
        motivo: matches.length === 0
          ? 'No coincide con un nombre normalizado de partidos.json.'
          : 'Coincide con más de un partido; no se asigna.',
      })
      continue
    }
    const { party, reason } = matches[0]!
    const linked = partyToFiles.get(party.externalId) ?? []
    linked.push(fileName)
    partyToFiles.set(party.externalId, linked)
    if (linked.length > 1) {
      records.push({
        fileName,
        partyId: party.externalId,
        partyName: party.nombre_oficial,
        matchReason: reason,
        status: `AMBIGUO: varios PDF para el partido (${linked.join(', ')})`,
      })
      continue
    }
    try {
      const document = await resolvePartyDocument('planes', party.externalId, resolve(plansDirectory, fileName))
      const pages = await extractPdfPages(document.path)
      const pageGroups = groupPages(pages)
      const maxCallsPerBlock = pageGroups.reduce((max, group) => Math.max(
        max,
        (group.length * 2 - 1) * MAX_BLOCK_REQUESTS,
      ), 0)
      const preflight = planPreflight(pages, fileName, maxCallsPerBlock)
      const stable = await createStablePlanRunDirectory(
        party.externalId,
        document.path,
        model,
        PLAN_PROMPT_VERSION,
      )
      let cachedBlocks = 0
      for (const [index, group] of pageGroups.entries()) {
        const cached = await readPlanBlockCache<unknown>(
          planBlockCachePath(stable.directory, index + 1),
          {
            model,
            promptVersion: PLAN_PROMPT_VERSION,
            pdfSha256: stable.digest,
            block: index + 1,
            pages: group.map(({ page }) => page),
          },
        )
        if (cached) cachedBlocks += 1
      }
      const rawMaximum = (pageGroups.length - cachedBlocks) * maxCallsPerBlock
      const maxCalls = preflight.stopped ? 0 : Math.min(40, rawMaximum)
      let period: string | null = null
      let periodError: string | null = null
      try {
        period = findPlanPeriod(pages).periodo
      } catch (error) {
        periodError = error instanceof Error ? error.message : String(error)
      }
      const identity = inspectBatchPartyIdentity(pages, party.externalId, parties)
      const noAi = excludedPartyIds.has(party.externalId)
      records.push({
        fileName,
        path: document.path,
        partyId: party.externalId,
        partyName: party.nombre_oficial,
        matchReason: reason,
        pageCount: pages.length,
        lowTextPages: preflight.possibleScanCount,
        lowTextPageNumbers: preflight.possibleScanPages.map(({ page }) => page),
        scanStop: preflight.stopped,
        blocks: pageGroups.length,
        callsPerRequest: PLAN_REQUEST_RETRY_BUDGET,
        maxRequestsPerBlock: maxCallsPerBlock,
        cachedBlocks,
        uncachedBlocks: pageGroups.length - cachedBlocks,
        uncappedCalls: rawMaximum,
        maxCalls,
        period,
        periodError,
        identity,
        excludedFromAdditionalBatch: noAi,
        status: noAi
          ? 'EXCLUIDO: plan de Perú Libre o SíCreo'
          : preflight.stopped
            ? 'APARTADO: más del 20 % de páginas sin texto'
            : !identity.accepted
              ? 'APARTADO: identidad textual no confirmada'
              : null,
      })
    } catch (error) {
      records.push({
        fileName,
        partyId: party.externalId,
        partyName: party.nombre_oficial,
        matchReason: reason,
        status: 'CORRUPTO O PROTEGIDO',
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  for (const [partyId, files] of partyToFiles) {
    if (files.length > 1) {
      for (const record of records) {
        if ('partyId' in record && record.partyId === partyId) {
          record.status = `AMBIGUO: varios PDF para el partido (${files.join(', ')})`
        }
      }
    }
  }
  const matchedIds = new Set(partyToFiles.keys())
  const partiesWithoutPdf = parties.filter(({ externalId }) => !matchedIds.has(externalId))
  return { records, partiesWithoutPdf }
}

async function generateQualityReport(record: Record<string, unknown>, model: string) {
  if (typeof record.partyId !== 'string' || typeof record.path !== 'string') return null
  const stable = await createStablePlanRunDirectory(
    record.partyId,
    record.path,
    model,
    PLAN_PROMPT_VERSION,
  )
  const reportPath = resolve(stable.directory, 'informe-revision.json')
  try {
    const report = JSON.parse(await readFile(reportPath, 'utf8')) as Record<string, unknown>
    return { stable, report, gate: evaluatePlanQualityGate(report) }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

async function persistBatchRun(
  record: Record<string, unknown>,
  model: string,
  result: Record<string, unknown>,
) {
  if (typeof record.partyId !== 'string' || typeof record.path !== 'string') return
  const stable = await createStablePlanRunDirectory(
    record.partyId,
    record.path,
    model,
    PLAN_PROMPT_VERSION,
  )
  await writeJson(resolve(stable.directory, 'batch-run.json'), {
    updatedAt: new Date().toISOString(),
    ...result,
  })
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const parties = await loadParties()
  const inventory = await inspectDocuments(parties, options.model)
  const candidates = inventory.records.filter((record) =>
    typeof record.partyId === 'string' &&
    !record.excludedFromAdditionalBatch &&
    !record.status,
  )
  const selectedIds = options.approvedPartyIds.length > 0
    ? new Set(options.approvedPartyIds)
    : null
  if (selectedIds) {
    const unknown = [...selectedIds].filter((partyId) => !candidates.some((record) => record.partyId === partyId))
    if (unknown.length > 0) throw new Error(`IDs aprobados desconocidos, ambiguos o apartados: ${unknown.join(', ')}.`)
  }
  const selected = selectedIds
    ? candidates.filter((record) => selectedIds.has(String(record.partyId)))
    : candidates
  const estimatedCalls = selected.reduce((sum, record) => sum + Number(record.maxCalls ?? 0), 0)
  if (!options.confirmed) {
    console.log(JSON.stringify({
      mode: 'PREFLIGHT_SIN_IA',
      modelo: options.model,
      pdfsEncontrados: inventory.records.length,
      planesCandidatos: candidates.length,
      planesSeleccionados: selected.length,
      llamadasMaximasEstimadas: Math.min(estimatedCalls, options.maxCalls ?? estimatedCalls),
      limiteGlobalSolicitado: options.maxCalls,
      maxLlamadasPorPlan: 40,
      desgloseReintentosPorSolicitud: PLAN_REQUEST_RETRY_BUDGET,
      planes: inventory.records.map(({ path: _path, ...record }) => record),
      partidosSinPdf: inventory.partiesWithoutPdf,
      extraccionIniciada: false,
    }, null, 2))
    return
  }

  let globalCalls = 0
  const results: Array<Record<string, unknown>> = []
  for (const record of selected) {
    const remaining = options.maxCalls! - globalCalls
    if (remaining <= 0) {
      const result = { partyId: record.partyId, status: 'APARTADO: presupuesto global agotado' }
      results.push(result)
      await persistBatchRun(record, options.model, result)
      continue
    }
    const callLimit = Math.min(40, remaining, Number(record.maxCalls ?? 0))
    if (callLimit <= 0) {
      const result = {
        partyId: record.partyId,
        status: 'COMPLETADO DESDE CACHÉ O SIN LLAMADAS PENDIENTES',
      }
      results.push(result)
      await persistBatchRun(record, options.model, result)
      continue
    }
    let logPath: string | null = null
    let beforeCalls: number | null = null
    let callsUsed = 0
    let callsAccounted = false
    try {
      const stable = await createStablePlanRunDirectory(
        String(record.partyId),
        String(record.path),
        options.model,
        PLAN_PROMPT_VERSION,
      )
      logPath = resolve(stable.directory, 'respuestas-ia.jsonl')
      beforeCalls = await countLoggedCalls(logPath)
      const child = await runExtractor([
        '--party-id', String(record.partyId),
        '--pdf', String(record.path),
        '--model', options.model,
        '--max-calls', String(callLimit),
        '--batch-identity',
        '--yes',
      ])
      const callsAfter = await countLoggedCalls(logPath)
      callsUsed = Math.max(0, callsAfter - beforeCalls)
      globalCalls += callsUsed
      callsAccounted = true
      const after = await generateQualityReport(record, options.model)
      if (!after) {
        const result = {
          partyId: record.partyId,
          status: 'FALLÓ: no se generó informe de revisión',
          exitCode: child.exitCode,
          callsUsed,
          stdout: child.stdout,
          stderr: child.stderr,
        }
        results.push(result)
        await persistBatchRun(record, options.model, result)
        continue
      }
      const gateFile = resolve(after.stable.directory, 'batch-compuerta.json')
      await writeJson(gateFile, { ...after.gate, partyId: record.partyId, callsUsed })
      const result = {
        partyId: record.partyId,
        status: child.exitCode === 0 && after.gate.status === 'PASSED'
          ? 'COMPLETADO Y APTO PARA REVISIÓN'
          : after.gate.status === 'FAILED'
            ? 'FALLÓ COMPUERTA DE CALIDAD; NO PROMOVER'
            : 'EXTRACCIÓN INCOMPLETA; NO PROMOVER',
        callsUsed,
        gate: after.gate,
        draftDirectory: after.stable.directory,
        stderr: child.stderr,
      }
      results.push(result)
      await persistBatchRun(record, options.model, result)
    } catch (error) {
      if (!callsAccounted && logPath && beforeCalls !== null) {
        const callsAfter = await countLoggedCalls(logPath)
        callsUsed = Math.max(0, callsAfter - beforeCalls)
        globalCalls += callsUsed
      }
      const result = {
        partyId: record.partyId,
        status: 'FALLÓ; se continúa con el siguiente plan',
        callsUsed,
        error: error instanceof Error ? error.message : String(error),
      }
      results.push(result)
      await persistBatchRun(record, options.model, result)
    }
  }
  console.log(JSON.stringify({
    mode: 'LOTE',
    llamadasRealizadas: globalCalls,
    limiteGlobal: options.maxCalls,
    resultados: results,
  }, null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido en extracción por lote.')
  process.exitCode = 1
})
