import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { z } from 'zod'
import { collectionSchemas } from '../src/importer/v2Schemas.js'
import { writeJson } from '../src/extraction/extractionSupport.js'

const corpusDirectory = fileURLToPath(new URL('../../corpus/', import.meta.url))

async function readCollection(name: 'partidos'): Promise<z.infer<typeof collectionSchemas.partidos>>
async function readCollection(name: 'planes_gobierno'): Promise<z.infer<typeof collectionSchemas.planes_gobierno>>
async function readCollection(name: 'partidos' | 'planes_gobierno') {
  const file = resolve(corpusDirectory, `${name}.json`)
  const raw: unknown = JSON.parse(await readFile(file, 'utf8'))
  return collectionSchemas[name].parse(raw)
}

async function main() {
  const [parties, plans] = await Promise.all([
    readCollection('partidos'),
    readCollection('planes_gobierno'),
  ])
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
