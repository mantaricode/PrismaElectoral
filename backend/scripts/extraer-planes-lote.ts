import { spawn } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { extractPdfPages } from '../src/extraction/pdfText.js'
import {
  createStablePlanRunDirectory,
  groupPages,
  planPageGroupSplit,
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
  estimateBatchCallBudget,
  inspectBatchPartyIdentity,
  maxPlanCallLimit,
  matchPlanParty,
  orderSelectedBatchPlans,
  remainingPlanCallLimit,
  type ObservedPlanRun,
  type BatchParty,
} from '../src/extraction/planBatch.js'

const backendDirectory = fileURLToPath(new URL('../', import.meta.url))
const corpusDirectory = resolve(backendDirectory, '..', 'corpus')
const plansDirectory = resolve(corpusDirectory, 'documents', 'planes')
const draftsDirectory = resolve(backendDirectory, '.work', 'pdf-extraction', 'drafts')
const excludedPartyIds = new Set(['partido:peru-libre', 'partido:sicreo'])
const progresemosPartyId = 'partido:progresemos'
const userConfirmedPartyId = 'partido:renovacion-popular'
const userConfirmationNote =
  'identificado por el usuario: la carátula muestra solo un logotipo sin el nombre del partido y el nombre no aparece en el texto; confirmación del usuario'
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
  confirmedPartyId: string | null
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
      !['--party-ids', '--max-calls', '--model', '--confirm-party'].includes(key) ||
      !value ||
      value.startsWith('--') ||
      values.has(key)
    ) {
      throw new Error('Uso: npm run extract:plans [--party-ids partido:uno,partido:dos --max-calls N --model nombre --confirm-party partido:renovacion-popular --yes]')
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
  const confirmedPartyId = values.get('--confirm-party') ?? null
  if (confirmedPartyId && confirmedPartyId !== userConfirmedPartyId) {
    throw new Error(`--confirm-party solo está autorizado para ${userConfirmedPartyId}.`)
  }
  if (confirmedPartyId && !approvedPartyIds.includes(confirmedPartyId)) {
    throw new Error('--confirm-party debe estar incluido en --party-ids.')
  }
  const model = values.get('--model')?.trim() || modelDefault
  if (!model) throw new Error('--model no puede estar vacío.')
  return { approvedPartyIds, maxCalls, model, confirmed, confirmedPartyId }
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

async function readObservedBatchRuns(): Promise<ObservedPlanRun[]> {
  const observed: ObservedPlanRun[] = []
  let partyDirectories
  try {
    partyDirectories = await readdir(draftsDirectory, { withFileTypes: true })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return observed
    throw error
  }
  for (const partyDirectory of partyDirectories) {
    if (!partyDirectory.isDirectory()) continue
    const partyPath = resolve(draftsDirectory, partyDirectory.name)
    const runDirectories = await readdir(partyPath, { withFileTypes: true })
    for (const runDirectory of runDirectories) {
      if (!runDirectory.isDirectory()) continue
      const batchPath = resolve(partyPath, runDirectory.name, 'batch-run.json')
      let raw: string
      try {
        raw = await readFile(batchPath, 'utf8')
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue
        throw error
      }
      const run = z.object({
        blocks: z.number().int().positive(),
      }).passthrough().parse(JSON.parse(raw))
      const logPath = resolve(partyPath, runDirectory.name, 'respuestas-ia.jsonl')
      let log: string
      try {
        log = await readFile(logPath, 'utf8')
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue
        throw error
      }
      const entries = log.split(/\r?\n/u).filter(Boolean)
      const parsedEntries: unknown[] = entries.map((entry) => JSON.parse(entry) as unknown)
      observed.push({ blocks: run.blocks, calls: parsedEntries.length })
    }
  }
  return observed
}

async function newLogHas503(path: string, previousCount: number) {
  try {
    const lines = (await readFile(path, 'utf8')).split(/\r?\n/u).filter(Boolean)
    return lines.slice(previousCount).some((line) => {
      const entry: unknown = JSON.parse(line)
      return typeof entry === 'object' && entry !== null && 'status' in entry &&
        entry.status === 503
    })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false
    throw error
  }
}

async function newLogHas429(path: string, previousCount: number) {
  try {
    const lines = (await readFile(path, 'utf8')).split(/\r?\n/u).filter(Boolean)
    return lines.slice(previousCount).some((line) => {
      const entry: unknown = JSON.parse(line)
      return typeof entry === 'object' && entry !== null && 'status' in entry &&
        entry.status === 429
    })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false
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

function runNpmScript(scriptName: string) {
  const npmExecPath = process.env.npm_execpath
  const command = npmExecPath ? process.execPath : 'npm'
  const args = npmExecPath
    ? [npmExecPath, 'run', scriptName]
    : ['run', scriptName]
  return new Promise<{ exitCode: number | null; stdout: string; stderr: string }>((resolveRun, reject) => {
    const child = spawn(command, args, {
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

async function refreshCoverageReport() {
  const result = await runNpmScript('corpus:coverage')
  if (result.exitCode !== 0) {
    throw new Error(
      `No se pudo actualizar el informe de cobertura (código ${String(result.exitCode)}): ${result.stderr.trim()}`,
    )
  }
}

async function inspectDocuments(
  parties: readonly BatchParty[],
  model: string,
  confirmedPartyId: string | null,
) {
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
      const pageGroupSplit = planPageGroupSplit(party.externalId)
      const pageGroups = groupPages(pages, 5, pageGroupSplit)
      const maxCallsPerBlock = pageGroups.reduce((max, group) => Math.max(
        max,
        (group.length * 2 - 1) * MAX_BLOCK_REQUESTS,
      ), 0)
      const preflight = planPreflight(pages, fileName, maxCallsPerBlock, undefined, pageGroupSplit)
      const stable = await createStablePlanRunDirectory(
        party.externalId,
        document.path,
        model,
        PLAN_PROMPT_VERSION,
      )
      const previouslyUsedCalls = await countLoggedCalls(
        resolve(stable.directory, 'respuestas-ia.jsonl'),
      )
      let cachedBlocks = 0
      for (const [index, group] of pageGroups.entries()) {
        if (pageGroupSplit && index + 1 >= pageGroupSplit.block) continue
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
      const identity = inspectBatchPartyIdentity(pages, party.externalId, parties)
      const explicitlyConfirmed = party.externalId === confirmedPartyId
      const identityAccepted = identity.accepted ||
        (explicitlyConfirmed && identity.otherPartyMentions.length === 0)
      const identityConfirmation = identityAccepted && explicitlyConfirmed
        ? userConfirmationNote
        : null
      const periodEvidence = findPlanPeriod(pages)
      const noAi = excludedPartyIds.has(party.externalId)
      const perPlanCallLimit = party.externalId === progresemosPartyId
        ? previouslyUsedCalls + 40
        : maxPlanCallLimit(pageGroups.length)
      const remainingPlanCalls = Math.max(0, perPlanCallLimit - previouslyUsedCalls)
      const maxCalls = preflight.stopped ? 0 : Math.min(remainingPlanCalls, rawMaximum)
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
        previouslyUsedCalls,
        uncappedCalls: rawMaximum,
        maxCalls,
        perPlanCallLimit,
        remainingPlanCalls,
        period: periodEvidence.periodo,
        periodRule: periodEvidence.regla,
        periodNoExplicit: periodEvidence.periodoNoExplicito,
        periodConflict: periodEvidence.conflicto,
        periodRanges: periodEvidence.rangosEnConflicto,
        identity,
        identityConfirmation,
        excludedFromAdditionalBatch: noAi,
        status: noAi
          ? 'EXCLUIDO: plan de Perú Libre o SíCreo'
          : preflight.stopped
            ? 'APARTADO: más del 20 % de páginas sin texto'
            : !identityAccepted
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
    pdfSha256: stable.digest,
    blocks: record.blocks,
    pageCount: record.pageCount,
    pagesWithoutText: record.lowTextPages,
    identity: record.identity ?? null,
    identityConfirmation: record.identityConfirmation ?? null,
    period: record.period,
    periodRule: record.periodRule,
    periodNoExplicit: record.periodNoExplicit,
    periodConflict: record.periodConflict,
    periodRanges: record.periodRanges,
    ...result,
  })
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const parties = await loadParties()
  const inventory = await inspectDocuments(parties, options.model, options.confirmedPartyId)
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
  const orderedSelected = orderSelectedBatchPlans(
    selected,
    options.approvedPartyIds,
  )
  const pendingBlocks = selected.reduce(
    (sum, record) => sum + Number(record.uncachedBlocks ?? 0),
    0,
  )
  const budgetEstimate = estimateBatchCallBudget(
    pendingBlocks,
    await readObservedBatchRuns(),
    options.maxCalls,
  )
  if (!options.confirmed) {
    console.log(JSON.stringify({
      mode: 'PREFLIGHT_SIN_IA',
      modelo: options.model,
      pdfsEncontrados: inventory.records.length,
      planesCandidatos: candidates.length,
      planesSeleccionados: selected.length,
      bloquesPendientes: pendingBlocks,
      llamadasEsperadasEstimadas: budgetEstimate.expectedCalls,
      llamadasPeorCasoEstimadas: budgetEstimate.worstCaseCalls,
      mediaObservadaLlamadasPorBloque: budgetEstimate.averageCallsPerBlock,
      maximoObservadoPorPlanLlamadasPorBloque: budgetEstimate.maximumObservedCallsPerBlock,
      historialObservado: {
        planes: budgetEstimate.observedRuns,
        bloques: budgetEstimate.observedBlocks,
        llamadas: budgetEstimate.observedCalls,
      },
      advertenciaPresupuesto: budgetEstimate.expectedExceedsRemaining
        ? 'La estimación esperada supera el saldo global; el lote no se bloquea por esta estimación.'
        : null,
      limiteGlobalSolicitado: options.maxCalls,
      topeLlamadasPorPlan: 'max(40, 2 × bloques)',
      desgloseReintentosPorSolicitud: PLAN_REQUEST_RETRY_BUDGET,
      planes: inventory.records.map(({ path: _path, ...record }) => record),
      partidosSinPdf: inventory.partiesWithoutPdf,
      extraccionIniciada: false,
    }, null, 2))
    return
  }

  let globalCalls = 0
  const results: Array<Record<string, unknown>> = []
  let consecutive503Failures = 0
  let pausedFor503 = false
  let pausedFor429 = false
  let stoppedForGlobalBudget = false
  for (const [index, record] of orderedSelected.entries()) {
    const remaining = options.maxCalls! - globalCalls
    if (remaining <= 0) {
      stoppedForGlobalBudget = true
      for (const pending of orderedSelected.slice(index)) {
        const result = {
          partyId: pending.partyId,
          status: 'NO INICIADO: presupuesto global agotado',
          callsUsed: 0,
        }
        results.push(result)
        await persistBatchRun(pending, options.model, result)
        await refreshCoverageReport()
      }
      break
    }
    const perPlanLimit = maxPlanCallLimit(Number(record.blocks ?? 0))
    const callLimit = Math.min(perPlanLimit, remaining, Number(record.maxCalls ?? 0))
    if (callLimit <= 0) {
      const result = {
        partyId: record.partyId,
        status: 'COMPLETADO DESDE CACHÉ O SIN LLAMADAS PENDIENTES',
        callsUsed: 0,
      }
      results.push(result)
      await persistBatchRun(record, options.model, result)
      await refreshCoverageReport()
      continue
    }
    let logPath: string | null = null
    let beforeCalls: number | null = null
    let callsUsed = 0
    let callsAccounted = false
    let failureDue503 = false
    let failureDue429 = false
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
        String(record.partyId) === userConfirmedPartyId
          ? '--confirm-party'
          : '--batch-identity',
        '--yes',
      ])
      const callsAfter = await countLoggedCalls(logPath)
      callsUsed = Math.max(0, callsAfter - beforeCalls)
      globalCalls += callsUsed
      callsAccounted = true
      failureDue503 = child.exitCode !== 0 &&
        await newLogHas503(logPath, beforeCalls)
      failureDue429 = await newLogHas429(logPath, beforeCalls)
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
      } else {
        const gate = child.exitCode === 0
          ? after.gate
          : {
            ...after.gate,
            status: 'FAILED' as const,
            failures: [...new Set([...after.gate.failures, 'extractionIncomplete'])],
          }
        const gateFile = resolve(after.stable.directory, 'batch-compuerta.json')
        await writeJson(gateFile, { ...gate, partyId: record.partyId, callsUsed })
        const result = {
          partyId: record.partyId,
          status: child.exitCode === 0 && gate.status === 'PASSED'
            ? 'COMPLETADO Y APTO PARA REVISIÓN'
            : gate.status === 'FAILED'
              ? 'FALLÓ COMPUERTA DE CALIDAD; NO PROMOVER'
              : 'EXTRACCIÓN INCOMPLETA; NO PROMOVER',
          callsUsed,
          gate,
          draftDirectory: after.stable.directory,
          stderr: child.stderr,
        }
        results.push(result)
        await persistBatchRun(record, options.model, result)
      }
    } catch (error) {
      if (logPath && beforeCalls !== null) {
        if (!callsAccounted) {
          const callsAfter = await countLoggedCalls(logPath)
          callsUsed = Math.max(0, callsAfter - beforeCalls)
          globalCalls += callsUsed
        }
        failureDue503 = failureDue503 || await newLogHas503(logPath, beforeCalls)
        failureDue429 = failureDue429 || await newLogHas429(logPath, beforeCalls)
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
    consecutive503Failures = failureDue503 ? consecutive503Failures + 1 : 0
    await refreshCoverageReport()
    if (failureDue429) {
      pausedFor429 = true
      break
    }
    if (consecutive503Failures >= 5) {
      pausedFor503 = true
      break
    }
  }
  console.log(JSON.stringify({
    mode: 'LOTE',
    llamadasRealizadas: globalCalls,
    limiteGlobal: options.maxCalls,
    pausadoPorCincoFallos503: pausedFor503,
    pausadoPorCuota429: pausedFor429,
    presupuestoGlobalAgotado: stoppedForGlobalBudget,
    resultados: results,
  }, null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error desconocido en extracción por lote.')
  process.exitCode = 1
})
