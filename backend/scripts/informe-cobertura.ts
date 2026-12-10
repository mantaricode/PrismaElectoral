import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { collectionSchemas } from '../src/importer/v2Schemas.js'
import { evaluatePlanQualityGate } from '../src/extraction/planBatch.js'
import { slug, writeJson, workDirectory } from '../src/extraction/extractionSupport.js'

const corpusDirectory = fileURLToPath(new URL('../../corpus/', import.meta.url))
const qualityReportSchema = z.object({
  pdfSha256: z.string().optional(),
  fechaExtraccion: z.string().optional(),
  propuestasExtraidas: z.number().optional(),
  propuestasVerificadasAutomaticamente: z.number().optional(),
  cantidadPropuestasRechazadas: z.number().optional(),
  totalPaginas: z.number().optional(),
  paginasSinTexto: z.number().optional(),
  paginasSinPropuestasDetalle: z.array(z.object({
    estado: z.string().optional(),
  })).optional(),
  periodoFuente: z.object({
    periodo: z.string().nullable().optional(),
    regla: z.string().optional(),
    periodoNoExplicito: z.boolean().optional(),
    conflicto: z.boolean().optional(),
    rangosEnConflicto: z.array(z.object({
      periodo: z.string(),
      frecuencia: z.number(),
      paginas: z.array(z.number()),
    })).optional(),
  }).nullable().optional(),
})
const batchGateSchema = z.object({
  status: z.enum(['PASSED', 'FAILED']),
  failures: z.array(z.string()).optional(),
})
const batchRunSchema = z.object({
  updatedAt: z.string(),
  pdfSha256: z.string().optional(),
  partyId: z.string(),
  status: z.string(),
  callsUsed: z.number().optional(),
  identityConfirmation: z.string().nullable().optional(),
  blocks: z.number().optional(),
  pageCount: z.number().optional(),
  pagesWithoutText: z.number().optional(),
  period: z.string().optional(),
  periodRule: z.string().optional(),
  periodNoExplicit: z.boolean().optional(),
  periodConflict: z.boolean().optional(),
  periodRanges: z.array(z.object({
    periodo: z.string(),
    frecuencia: z.number(),
    paginas: z.array(z.number()),
  })).optional(),
})

async function readCollection(name: 'partidos'): Promise<z.infer<typeof collectionSchemas.partidos>>
async function readCollection(name: 'planes_gobierno'): Promise<z.infer<typeof collectionSchemas.planes_gobierno>>
async function readCollection(name: 'propuestas'): Promise<z.infer<typeof collectionSchemas.propuestas>>
async function readCollection(name: 'partidos' | 'planes_gobierno' | 'propuestas') {
  const file = resolve(corpusDirectory, `${name}.json`)
  const raw: unknown = JSON.parse(await readFile(file, 'utf8'))
  return collectionSchemas[name].parse(raw)
}

async function listQualityReports(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => listQualityReports(join(directory, entry.name))))
  return [
    ...entries
      .filter((entry) => entry.isFile() && entry.name === 'informe-revision.json')
      .map((entry) => join(directory, entry.name)),
    ...nested.flat(),
  ]
}

async function listFilesNamed(directory: string, fileName: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => listFilesNamed(join(directory, entry.name), fileName)))
  return [
    ...entries
      .filter((entry) => entry.isFile() && entry.name === fileName)
      .map((entry) => join(directory, entry.name)),
    ...nested.flat(),
  ]
}

async function readOptionalBatchRun(path: string) {
  try {
    return batchRunSchema.parse(JSON.parse(await readFile(path, 'utf8')))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

async function latestBatchRun(partyId: string) {
  const directory = resolve(workDirectory, 'drafts', slug(partyId))
  let batchFiles: string[]
  try {
    batchFiles = await listFilesNamed(directory, 'batch-run.json')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
  const runs = []
  for (const path of batchFiles) {
    const run = batchRunSchema.parse(JSON.parse(await readFile(path, 'utf8')))
    if (run.partyId === partyId) runs.push({ path, run })
  }
  runs.sort((left, right) => right.run.updatedAt.localeCompare(left.run.updatedAt))
  return runs[0] ?? null
}

async function latestMatchingReport(pdfPath: string) {
  const digest = createHash('sha256').update(await readFile(pdfPath)).digest('hex')
  const reportFiles = await listQualityReports(workDirectory)
  const reports = []
  for (const reportPath of reportFiles) {
    const report = qualityReportSchema.parse(
      JSON.parse(await readFile(reportPath, 'utf8')),
    )
    if (report.pdfSha256 === digest) reports.push({ reportPath, report })
  }
  reports.sort((left, right) =>
    (right.report.fechaExtraccion ?? '').localeCompare(left.report.fechaExtraccion ?? ''),
  )
  return reports[0] ?? null
}

async function gateForReport(
  reportPath: string,
  report: z.infer<typeof qualityReportSchema>,
  batchRun: z.infer<typeof batchRunSchema> | null,
) {
  const gatePath = resolve(dirname(reportPath), 'batch-compuerta.json')
  try {
    return batchGateSchema.parse(JSON.parse(await readFile(gatePath, 'utf8')))
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    if (batchRun?.status.includes('FALLÓ')) {
      return { status: 'FAILED' as const, failures: ['extractionFailed'] }
    }
    return evaluatePlanQualityGate(report)
  }
}

async function readRunReport(runPath: string) {
  const reportPath = resolve(dirname(runPath), 'informe-revision.json')
  try {
    const report = qualityReportSchema.parse(
      JSON.parse(await readFile(reportPath, 'utf8')),
    )
    return { reportPath, report }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

async function main() {
  const [parties, plans, proposals] = await Promise.all([
    readCollection('partidos'),
    readCollection('planes_gobierno'),
    readCollection('propuestas'),
  ])
  const plansByParty = new Map(plans.map((plan) => [String(plan.partido_ref), plan]))
  const proposalCounts = new Map<string, { total: number; verified: number }>()
  for (const proposal of proposals) {
    const current = proposalCounts.get(String(proposal.plan_ref)) ?? { total: 0, verified: 0 }
    current.total += 1
    if (proposal.verificada) current.verified += 1
    proposalCounts.set(String(proposal.plan_ref), current)
  }
  const coverage = await Promise.all(parties.map(async (party) => {
    const plan = plansByParty.get(party.externalId)
    if (!plan) {
      const batch = await latestBatchRun(party.externalId)
      const draftReport = batch ? await readRunReport(batch.path) : null
      const gate = draftReport
        ? await gateForReport(draftReport.reportPath, draftReport.report, batch?.run ?? null)
        : batch?.run.status.includes('FALLÓ')
          ? { status: 'FAILED' as const, failures: ['extractionFailed'] }
          : null
      const periodEvidence = draftReport?.report.periodoFuente
      return {
        externalId: party.externalId,
        nombre_oficial: party.nombre_oficial,
        plan: false,
        propuestas: draftReport?.report.propuestasExtraidas ?? 0,
        verificadas: draftReport?.report.propuestasVerificadasAutomaticamente ?? 0,
        estadoExtraccion: batch?.run.status ?? null,
        llamadas: batch?.run.callsUsed ?? 0,
        identificacionPorUsuario: batch?.run.identityConfirmation ?? null,
        bloques: batch?.run.blocks ?? 0,
        omisionesPotenciales: (draftReport?.report.paginasSinTexto ?? batch?.run.pagesWithoutText ?? 0) +
          (draftReport?.report.paginasSinPropuestasDetalle
            ?.filter(({ estado }) => estado === 'POSIBLE OMISIÓN').length ?? 0),
        periodo: periodEvidence?.periodo ?? batch?.run.period ?? null,
        reglaPeriodo: periodEvidence?.regla ?? batch?.run.periodRule ?? null,
        periodoNoExplicito: periodEvidence?.periodoNoExplicito ?? batch?.run.periodNoExplicit ?? null,
        conflictoPeriodo: periodEvidence?.conflicto ?? batch?.run.periodConflict ?? null,
        estadoCompuerta: gate?.status ?? (batch ? 'PENDIENTE DE EVALUACIÓN' : 'SIN PLAN'),
        motivosCompuerta: gate?.failures ?? [],
      }
    }

    const counts = proposalCounts.get(plan.externalId) ?? { total: 0, verified: 0 }
    const pdfPath = resolve(corpusDirectory, plan.url_pdf)
    const matchedReport = await latestMatchingReport(pdfPath)
    if (!matchedReport) {
      const batch = await latestBatchRun(party.externalId)
      return {
        externalId: party.externalId,
        nombre_oficial: party.nombre_oficial,
        plan: true,
        propuestas: counts.total,
        verificadas: counts.verified,
        estadoExtraccion: batch?.run.status ?? null,
        llamadas: batch?.run.callsUsed ?? 0,
        identificacionPorUsuario: batch?.run.identityConfirmation ?? null,
        bloques: batch?.run.blocks ?? 0,
        omisionesPotenciales: batch?.run.pagesWithoutText ?? 0,
        periodo: batch?.run.period ?? null,
        reglaPeriodo: batch?.run.periodRule ?? null,
        periodoNoExplicito: batch?.run.periodNoExplicit ?? null,
        conflictoPeriodo: batch?.run.periodConflict ?? null,
        estadoCompuerta: 'PENDIENTE DE EVALUACIÓN',
        motivosCompuerta: ['No hay informe de extracción para el PDF vigente.'],
      }
    }
    const batchRun = await readOptionalBatchRun(
      resolve(dirname(matchedReport.reportPath), 'batch-run.json'),
    )
    const gate = await gateForReport(matchedReport.reportPath, matchedReport.report, batchRun)
    return {
      externalId: party.externalId,
      nombre_oficial: party.nombre_oficial,
      plan: true,
      propuestas: counts.total,
      verificadas: counts.verified,
      estadoExtraccion: batchRun?.status ?? null,
      llamadas: batchRun?.callsUsed ?? 0,
      identificacionPorUsuario: batchRun?.identityConfirmation ?? null,
      bloques: batchRun?.blocks ?? 0,
      omisionesPotenciales: (matchedReport.report.paginasSinTexto ?? batchRun?.pagesWithoutText ?? 0) +
        (matchedReport.report.paginasSinPropuestasDetalle
          ?.filter(({ estado }) => estado === 'POSIBLE OMISIÓN').length ?? 0),
      periodo: matchedReport.report.periodoFuente?.periodo ?? batchRun?.period ?? plan.periodo,
      reglaPeriodo: matchedReport.report.periodoFuente?.regla ?? batchRun?.periodRule ?? null,
      periodoNoExplicito: matchedReport.report.periodoFuente?.periodoNoExplicito ??
        batchRun?.periodNoExplicit ?? null,
      conflictoPeriodo: matchedReport.report.periodoFuente?.conflicto ??
        batchRun?.periodConflict ?? null,
      estadoCompuerta: gate.status,
      motivosCompuerta: gate.failures ?? [],
    }
  }))
  const partiesWithPlans = new Set(
    plans.map((plan) => String(plan.partido_ref)),
  )
  const report = {
    generatedAt: new Date().toISOString(),
    totalPartidos: parties.length,
    conPlan: parties
      .filter((party) => partiesWithPlans.has(party.externalId))
      .map((party) => ({ externalId: party.externalId, nombre_oficial: party.nombre_oficial })),
    pendientesPlan: parties
      .filter((party) => !partiesWithPlans.has(party.externalId))
      .map((party) => ({ externalId: party.externalId, nombre_oficial: party.nombre_oficial })),
    cobertura: coverage,
    observacion: parties.length === 0
      ? 'El corpus nuevo aún no contiene partidos.'
      : undefined,
  }
  await writeJson(resolve(corpusDirectory, 'informe-cobertura.json'), report)
  console.log(JSON.stringify(report, null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'No se pudo generar el informe de cobertura.')
  process.exitCode = 1
})
