import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { collectionSchemas } from '../src/importer/v2Schemas.js'
import { evaluatePlanQualityGate } from '../src/extraction/planBatch.js'
import { writeJson, workDirectory } from '../src/extraction/extractionSupport.js'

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
  }).nullable().optional(),
})
const batchGateSchema = z.object({
  status: z.enum(['PASSED', 'FAILED']),
  failures: z.array(z.string()).optional(),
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

async function gateForReport(reportPath: string, report: z.infer<typeof qualityReportSchema>) {
  const gatePath = resolve(dirname(reportPath), 'batch-compuerta.json')
  try {
    return batchGateSchema.parse(JSON.parse(await readFile(gatePath, 'utf8')))
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    return evaluatePlanQualityGate(report)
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
      return {
        externalId: party.externalId,
        nombre_oficial: party.nombre_oficial,
        plan: false,
        propuestas: 0,
        verificadas: 0,
        estadoCompuerta: 'SIN PLAN',
        motivosCompuerta: [],
      }
    }

    const counts = proposalCounts.get(plan.externalId) ?? { total: 0, verified: 0 }
    const pdfPath = resolve(corpusDirectory, plan.url_pdf)
    const matchedReport = await latestMatchingReport(pdfPath)
    if (!matchedReport) {
      return {
        externalId: party.externalId,
        nombre_oficial: party.nombre_oficial,
        plan: true,
        propuestas: counts.total,
        verificadas: counts.verified,
        estadoCompuerta: 'PENDIENTE DE EVALUACIÓN',
        motivosCompuerta: ['No hay informe de extracción para el PDF vigente.'],
      }
    }
    const gate = await gateForReport(matchedReport.reportPath, matchedReport.report)
    return {
      externalId: party.externalId,
      nombre_oficial: party.nombre_oficial,
      plan: true,
      propuestas: counts.total,
      verificadas: counts.verified,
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
