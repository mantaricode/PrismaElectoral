import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import type { RowDataPacket } from 'mysql2'
import { config, databaseConfigured } from '../config.js'
import { withRollbackTransaction } from '../db/transaction.js'
import { pool } from '../db/pool.js'
import { crudResources } from '../repositories/CrudResourceRegistry.js'
import { createCrudIntegrationApp } from './crudIntegrationApp.js'

const tableNames = Object.values(crudResources).map(({ table }) => table)
const integrationRequested = process.env.RUN_MARIADB_INTEGRATION === '1'
const adminTokenReady = typeof config.ADMIN_API_TOKEN === 'string' && config.ADMIN_API_TOKEN.length >= 32
const databaseTargetReady = databaseConfigured && config.DB_NAME === 'prisma_electoral_bd'
const canRunIntegration = integrationRequested && adminTokenReady && databaseTargetReady

if (integrationRequested && !adminTokenReady) {
  describe('MariaDB CRUD integration preflight', () => {
    it('requires a local ADMIN_API_TOKEN of at least 32 characters; no writes were attempted', () => {
      throw new Error('ADMIN_API_TOKEN is not configured. Set it locally; do not share it.')
    })
  })
} else if (integrationRequested && !databaseTargetReady) {
  describe('MariaDB CRUD integration preflight', () => {
    it('requires the existing prisma_electoral_bd target; no writes were attempted', () => {
      throw new Error('The configured database target is not prisma_electoral_bd.')
    })
  })
}

type Counts = Record<string, number>
let initialCounts: Counts | undefined

async function readCounts() {
  if (!pool) throw new Error('MariaDB pool is not configured.')
  const [databaseRows] = await pool.query<RowDataPacket[]>('SELECT DATABASE() AS database_name')
  if (databaseRows[0]?.database_name !== 'prisma_electoral_bd') {
    throw new Error('Connected database is not prisma_electoral_bd.')
  }

  const counts: Counts = {}
  for (const table of tableNames) {
    const [rows] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM \`${table}\``)
    counts[table] = Number(rows[0]?.total ?? 0)
  }
  return counts
}

async function scenario(work: (app: Express) => Promise<void>) {
  await withRollbackTransaction(async (connection) => {
    await work(createCrudIntegrationApp(connection))
  })
}

function postApi(app: Express, path: string, body: object, token = true) {
  const call = request(app).post(`/api${path}`)
  if (token) call.set('Authorization', `Bearer ${config.ADMIN_API_TOKEN}`)
  return call.send(body)
}

function putApi(app: Express, path: string, body: object) {
  return request(app).put(`/api${path}`)
    .set('Authorization', `Bearer ${config.ADMIN_API_TOKEN}`)
    .send(body)
}

function deleteApi(app: Express, path: string) {
  return request(app).delete(`/api${path}`)
    .set('Authorization', `Bearer ${config.ADMIN_API_TOKEN}`)
}

function recordId(response: request.Response) {
  return Number(response.body.data.id)
}

async function createElection(app: Express, suffix: string) {
  const response = await postApi(app, '/elections', {
    nombre: `Integración ${suffix}`,
    fecha_votacion: '2032-04-11',
  })
  expect(response.status).toBe(201)
  return recordId(response)
}

async function createParty(app: Express, suffix: string) {
  const response = await postApi(app, '/parties', { nombre: `Partido ${suffix}`, siglas: `P${suffix}` })
  expect(response.status).toBe(201)
  return recordId(response)
}

async function createPerson(app: Express, suffix: string) {
  const response = await postApi(app, '/people', { nombre_completo: `Persona ${suffix}` })
  expect(response.status).toBe(201)
  return recordId(response)
}

async function createPlan(app: Express, electionId: number, partyId: number, suffix: string) {
  const response = await postApi(app, '/plans', {
    eleccion_id: electionId,
    partido_id: partyId,
    titulo: `Plan ${suffix}`,
  })
  expect(response.status).toBe(201)
  return recordId(response)
}

async function createSource(app: Express, suffix: string) {
  const response = await postApi(app, '/sources', {
    naturaleza: 'OFICIAL',
    titulo: `Fuente ${suffix}`,
  })
  expect(response.status).toBe(201)
  return recordId(response)
}

async function createProposal(app: Express, planId: number, suffix: string) {
  const response = await postApi(app, '/proposals', {
    plan_id: planId,
    codigo: `PR-${suffix}`,
    titulo: `Propuesta ${suffix}`,
    resumen: 'Resumen de prueba transaccional',
  })
  expect(response.status).toBe(201)
  return recordId(response)
}

async function totalFor(app: Express, path: string) {
  const response = await request(app).get(`/api${path}?limit=500`)
  expect(response.status).toBe(200)
  return Number(response.body.total)
}

const integrationDescribe = canRunIntegration ? describe : describe.skip

integrationDescribe('CRUD MariaDB: una conexión por escenario y rollback obligatorio', () => {
  beforeAll(async () => {
    initialCounts = await readCounts()
    const nonEmptyTables = Object.entries(initialCounts).filter(([, count]) => count !== 0)
    if (nonEmptyTables.length) {
      throw new Error('The integration suite requires all 19 tables to be empty; no writes were attempted.')
    }
  })

  afterEach(async () => {
    if (!initialCounts) return
    expect(await readCounts()).toEqual(initialCounts)
  })

  afterAll(async () => {
    if (!initialCounts) return
    expect(await readCounts()).toEqual(initialCounts)
  })

  it('accepts only the configured bearer token before body validation', async () => {
    await scenario(async (app) => {
      const missing = await postApi(app, '/elections', { nombre: 'No debe insertarse' }, false)
      const invalid = await request(app).post('/api/elections')
        .set('Authorization', 'Bearer invalid-integration-token')
        .send({ nombre: 'No debe insertarse' })
      const validButInvalidBody = await postApi(app, '/elections', {})

      expect(missing.status).toBe(401)
      expect(invalid.status).toBe(401)
      expect(validButInvalidBody.status).toBe(400)
    })
  })

  it('CRUD de elecciones, partidos, personas, candidaturas y planes; FKs y borrado lógico', async () => {
    await scenario(async (app) => {
      const electionId = await createElection(app, 'A')
      const electionPath = `/elections/${electionId}`
      const readElection = await request(app).get(`/api${electionPath}`)
      expect(readElection.status).toBe(200)
      expect(readElection.body.data.nombre).toBe('Integración A')

      const duplicateElection = await postApi(app, '/elections', {
        nombre: 'Integración A',
        fecha_votacion: '2032-04-11',
      })
      expect(duplicateElection.status).toBe(409)
      expect((await postApi(app, '/elections', { nombre: 'Inválida', tipo_eleccion: 'INVALID' })).status).toBe(400)

      const partyId = await createParty(app, 'A')
      expect((await request(app).get(`/api/parties/${partyId}`)).status).toBe(200)
      const candidateId = await createPerson(app, 'A')
      expect((await request(app).get(`/api/people/${candidateId}`)).status).toBe(200)
      expect((await putApi(app, `/people/${candidateId}`, { biografia: 'Actualizada' })).status).toBe(200)

      const invalidReference = await postApi(app, '/candidacies', {
        eleccion_id: 4_294_967_000,
        candidato_id: candidateId,
        partido_id: partyId,
        cargo_postulado: 'Presidencia',
      })
      expect(invalidReference.status).toBe(409)

      const candidacyBody = {
        eleccion_id: electionId,
        candidato_id: candidateId,
        partido_id: partyId,
        cargo_postulado: 'Presidencia',
      }
      const candidacy = await postApi(app, '/candidacies', candidacyBody)
      expect(candidacy.status).toBe(201)
      const candidacyId = recordId(candidacy)
      expect((await request(app).get(`/api/candidacies/${candidacyId}`)).status).toBe(200)
      expect((await postApi(app, '/candidacies', candidacyBody)).status).toBe(409)
      expect((await putApi(app, `/candidacies/${candidacyId}`, { numero_lista: '1' })).status).toBe(200)
      expect((await deleteApi(app, `/elections/${electionId}`)).status).toBe(409)

      const planId = await createPlan(app, electionId, partyId, 'A')
      expect((await request(app).get(`/api/plans/${planId}`)).status).toBe(200)
      const duplicatePlan = await postApi(app, '/plans', {
        eleccion_id: electionId,
        partido_id: partyId,
        titulo: 'Plan duplicado',
      })
      expect(duplicatePlan.status).toBe(409)
      expect((await putApi(app, `/plans/${planId}`, { descripcion: 'Plan actualizado' })).status).toBe(200)

      expect((await deleteApi(app, `/candidacies/${candidacyId}`)).status).toBe(204)
      expect((await deleteApi(app, `/plans/${planId}`)).status).toBe(204)
      expect((await deleteApi(app, electionPath)).status).toBe(204)
      expect((await deleteApi(app, `/people/${candidateId}`)).status).toBe(204)
      expect((await deleteApi(app, `/parties/${partyId}`)).status).toBe(204)
      expect(Number((await request(app).get(`/api/people/${candidateId}`)).body.data.activo)).toBe(0)
      expect(Number((await request(app).get(`/api/parties/${partyId}`)).body.data.activo)).toBe(0)
    })
  })

  it('CRUD de temas, fuentes, propuestas, acciones, indicadores y plan_fuente', async () => {
    await scenario(async (app) => {
      const electionId = await createElection(app, 'B')
      const partyId = await createParty(app, 'B')
      const planId = await createPlan(app, electionId, partyId, 'B')
      const parentTopic = await postApi(app, '/topics', { nombre: 'Tema padre', slug: 'tema-padre-b' })
      expect(parentTopic.status).toBe(201)
      const parentTopicId = recordId(parentTopic)
      const topic = await postApi(app, '/topics', {
        tema_padre_id: parentTopicId,
        nombre: 'Tema hijo',
        slug: 'tema-hijo-b',
      })
      expect(topic.status).toBe(201)
      const topicId = recordId(topic)
      expect((await request(app).get(`/api/topics/${topicId}`)).status).toBe(200)
      expect((await putApi(app, `/topics/${topicId}`, { tema_padre_id: topicId })).status).toBe(400)
      expect((await putApi(app, `/topics/${topicId}`, { descripcion: 'Actualizado' })).status).toBe(200)

      const sourceId = await createSource(app, 'B')
      expect((await request(app).get(`/api/sources/${sourceId}`)).status).toBe(200)
      const planSource = await postApi(app, '/plan-sources', {
        plan_id: planId, fuente_id: sourceId, es_fuente_principal: true,
      })
      expect(planSource.status).toBe(201)
      const planSourceId = recordId(planSource)
      expect((await request(app).get(`/api/plan-sources/${planSourceId}`)).status).toBe(200)
      expect((await postApi(app, '/plan-sources', { plan_id: planId, fuente_id: sourceId })).status).toBe(409)
      expect((await putApi(app, `/plan-sources/${planSourceId}`, { observaciones: 'Verificado' })).status).toBe(200)
      expect((await deleteApi(app, `/plan-sources/${planSourceId}`)).status).toBe(204)

      const proposalId = await createProposal(app, planId, 'B')
      expect((await request(app).get(`/api/proposals/${proposalId}`)).status).toBe(200)
      expect((await putApi(app, `/proposals/${proposalId}`, { objetivo: 'Objetivo actualizado' })).status).toBe(200)
      expect((await postApi(app, '/proposals', {
        plan_id: planId, codigo: 'PR-B', titulo: 'Duplicada', resumen: 'Resumen',
      })).status).toBe(409)

      const action = await postApi(app, '/proposal-actions', {
        propuesta_id: proposalId, descripcion: 'Acción', orden: 1,
      })
      expect(action.status).toBe(201)
      const actionId = recordId(action)
      expect((await request(app).get(`/api/proposal-actions/${actionId}`)).status).toBe(200)
      expect((await postApi(app, '/proposal-actions', {
        propuesta_id: proposalId, descripcion: 'Orden duplicado', orden: 1,
      })).status).toBe(409)
      expect((await putApi(app, `/proposal-actions/${actionId}`, { descripcion: 'Acción actualizada' })).status).toBe(200)
      expect((await deleteApi(app, `/proposal-actions/${actionId}`)).status).toBe(204)

      const indicator = await postApi(app, '/proposal-indicators', {
        propuesta_id: proposalId, nombre: 'Indicador', valor_base: 1, valor_objetivo: 2,
      })
      expect(indicator.status).toBe(201)
      const indicatorId = recordId(indicator)
      expect((await request(app).get(`/api/proposal-indicators/${indicatorId}`)).status).toBe(200)
      expect((await putApi(app, `/proposal-indicators/${indicatorId}`, { unidad_medida: 'unidades' })).status).toBe(200)
      expect((await deleteApi(app, `/proposal-indicators/${indicatorId}`)).status).toBe(204)

      expect((await deleteApi(app, `/proposals/${proposalId}`)).status).toBe(204)
      expect((await deleteApi(app, `/topics/${topicId}`)).status).toBe(204)
      expect(Number((await request(app).get(`/api/topics/${topicId}`)).body.data.activo)).toBe(0)
      expect((await deleteApi(app, `/sources/${sourceId}`)).status).toBe(204)
      expect((await deleteApi(app, `/plans/${planId}`)).status).toBe(204)
    })
  })

  it('CRUD de propuesta_tema y evidencias principales de propuestas, candidatos y partidos', async () => {
    await scenario(async (app) => {
      const electionId = await createElection(app, 'C')
      const partyId = await createParty(app, 'C')
      const candidateId = await createPerson(app, 'C')
      const planId = await createPlan(app, electionId, partyId, 'C')
      const proposalId = await createProposal(app, planId, 'C')
      const sourceId = await createSource(app, 'C1')
      const secondSourceId = await createSource(app, 'C2')
      const topicOne = recordId(await postApi(app, '/topics', { nombre: 'Tema uno', slug: 'tema-uno-c' }))
      const topicTwo = recordId(await postApi(app, '/topics', { nombre: 'Tema dos', slug: 'tema-dos-c' }))

      const association = await postApi(app, '/proposal-topics', {
        propuesta_id: proposalId, tema_id: topicOne, es_principal: true,
      })
      expect(association.status).toBe(201)
      const associationPath = `/proposal-topics/${proposalId}/${topicOne}`
      expect((await request(app).get(`/api${associationPath}`)).status).toBe(200)
      expect((await putApi(app, associationPath, { es_principal: false })).status).toBe(200)
      expect((await postApi(app, '/proposal-topics', {
        propuesta_id: proposalId, tema_id: topicTwo, es_principal: true,
      })).status).toBe(201)
      expect((await postApi(app, '/proposal-topics', {
        propuesta_id: proposalId, tema_id: topicOne,
      })).status).toBe(409)
      expect((await deleteApi(app, `/proposal-topics/${proposalId}/${topicOne}`)).status).toBe(204)

      const mainProposalEvidence = await postApi(app, '/proposal-evidence', {
        propuesta_id: proposalId, fuente_id: sourceId, extracto_literal: 'Extracto', rol_evidencia: 'PRINCIPAL',
      })
      expect(mainProposalEvidence.status).toBe(201)
      expect((await request(app).get(`/api/proposal-evidence/${recordId(mainProposalEvidence)}`)).status).toBe(200)
      expect((await postApi(app, '/proposal-evidence', {
        propuesta_id: proposalId, fuente_id: secondSourceId, extracto_literal: 'Segundo', rol_evidencia: 'PRINCIPAL',
      })).status).toBe(409)
      expect((await putApi(app, `/proposal-evidence/${recordId(mainProposalEvidence)}`, {
        rol_evidencia: 'COMPLEMENTARIA',
      })).status).toBe(200)
      expect((await deleteApi(app, `/proposal-evidence/${recordId(mainProposalEvidence)}`)).status).toBe(204)

      const personEvidence = await postApi(app, '/candidate-evidence', {
        candidato_id: candidateId, fuente_id: sourceId, dato_respaldado: 'biografía',
        extracto_literal: 'Extracto', es_evidencia_principal: true,
      })
      expect(personEvidence.status).toBe(201)
      expect((await request(app).get(`/api/candidate-evidence/${recordId(personEvidence)}`)).status).toBe(200)
      expect((await postApi(app, '/candidate-evidence', {
        candidato_id: candidateId, fuente_id: secondSourceId, dato_respaldado: 'biografía',
        extracto_literal: 'Otro extracto', es_evidencia_principal: true,
      })).status).toBe(409)
      expect((await postApi(app, '/candidate-evidence', {
        candidato_id: candidateId, fuente_id: sourceId, dato_respaldado: 'otro dato',
        extracto_literal: 'Extracto', unicidad_principal: 1,
      })).status).toBe(400)
      const personEvidenceId = recordId(personEvidence)
      expect((await putApi(app, `/candidate-evidence/${personEvidenceId}`, {
        es_evidencia_principal: false,
      })).status).toBe(200)
      expect((await deleteApi(app, `/candidate-evidence/${personEvidenceId}`)).status).toBe(204)

      const partyEvidence = await postApi(app, '/party-evidence', {
        partido_id: partyId, fuente_id: sourceId, dato_respaldado: 'siglas',
        extracto_literal: 'Extracto', es_evidencia_principal: true,
      })
      expect(partyEvidence.status).toBe(201)
      expect((await request(app).get(`/api/party-evidence/${recordId(partyEvidence)}`)).status).toBe(200)
      expect((await postApi(app, '/party-evidence', {
        partido_id: partyId, fuente_id: secondSourceId, dato_respaldado: 'siglas',
        extracto_literal: 'Otro extracto', es_evidencia_principal: true,
      })).status).toBe(409)
      const partyEvidenceId = recordId(partyEvidence)
      expect((await putApi(app, `/party-evidence/${partyEvidenceId}`, {
        observaciones: 'Revisión',
      })).status).toBe(200)
      expect((await deleteApi(app, `/party-evidence/${partyEvidenceId}`)).status).toBe(204)
    })
  })

  it('CRUD de antecedentes, evidencia de antecedentes y conflictos con fuentes restringidas', async () => {
    await scenario(async (app) => {
      const electionId = await createElection(app, 'D')
      const partyId = await createParty(app, 'D')
      const candidateId = await createPerson(app, 'D')
      const planId = await createPlan(app, electionId, partyId, 'D')
      const sourceId = await createSource(app, 'D1')
      const secondSourceId = await createSource(app, 'D2')

      const antecedent = await postApi(app, '/antecedents', {
        candidato_id: candidateId, titulo: 'Antecedente', descripcion: 'Descripción',
      })
      expect(antecedent.status).toBe(201)
      const antecedentId = recordId(antecedent)
      expect((await request(app).get(`/api/antecedents/${antecedentId}`)).status).toBe(200)
      expect((await putApi(app, `/antecedents/${antecedentId}`, { estado_juridico: 'En revisión' })).status).toBe(200)

      const antecedentEvidence = await postApi(app, '/antecedent-evidence', {
        antecedente_id: antecedentId, fuente_id: sourceId, extracto_literal: 'Extracto', rol_evidencia: 'PRINCIPAL',
      })
      expect(antecedentEvidence.status).toBe(201)
      expect((await postApi(app, '/antecedent-evidence', {
        antecedente_id: antecedentId, fuente_id: secondSourceId, extracto_literal: 'Otro', rol_evidencia: 'PRINCIPAL',
      })).status).toBe(409)
      const antecedentEvidenceId = recordId(antecedentEvidence)
      expect((await request(app).get(`/api/antecedent-evidence/${antecedentEvidenceId}`)).status).toBe(200)
      expect((await putApi(app, `/antecedent-evidence/${antecedentEvidenceId}`, {
        rol_evidencia: 'COMPLEMENTARIA',
      })).status).toBe(200)
      expect((await deleteApi(app, `/antecedent-evidence/${antecedentEvidenceId}`)).status).toBe(204)

      const conflict = await postApi(app, '/conflicts', {
        plan_id: planId, descripcion_conflicto: 'Discrepancia',
      })
      expect(conflict.status).toBe(201)
      const conflictId = recordId(conflict)
      expect((await request(app).get(`/api/conflicts/${conflictId}`)).status).toBe(200)
      expect((await postApi(app, '/conflicts', {
        descripcion_conflicto: 'Sin entidad afectada',
      })).status).toBe(400)
      expect((await putApi(app, `/conflicts/${conflictId}`, { estado: 'RESUELTO' })).status).toBe(200)

      const conflictSource = await postApi(app, '/conflict-sources', {
        conflicto_id: conflictId, fuente_id: sourceId, pagina_pdf: 8,
      })
      expect(conflictSource.status).toBe(201)
      expect((await request(app).get(`/api/conflict-sources/${recordId(conflictSource)}`)).status).toBe(200)
      expect((await postApi(app, '/conflict-sources', {
        conflicto_id: conflictId, fuente_id: sourceId, pagina_pdf: 8,
      })).status).toBe(409)
      expect((await deleteApi(app, `/plans/${planId}`)).status).toBe(409)
      const conflictSourceId = recordId(conflictSource)
      expect((await putApi(app, `/conflict-sources/${conflictSourceId}`, {
        papel_en_conflicto: 'RESPALDA_VERSION_A',
      })).status).toBe(200)
      expect((await deleteApi(app, `/conflict-sources/${conflictSourceId}`)).status).toBe(204)
      expect((await deleteApi(app, `/conflicts/${conflictId}`)).status).toBe(204)
      expect((await deleteApi(app, `/antecedents/${antecedentId}`)).status).toBe(204)
      expect((await deleteApi(app, `/plans/${planId}`)).status).toBe(204)
    })
  })

  it('revierte padre e hijos al fallar una fuente o tema secundario en cada alta compuesta', async () => {
    await scenario(async (app) => {
      const electionId = await createElection(app, 'E')
      const partyId = await createParty(app, 'E')
      const candidateId = await createPerson(app, 'E')
      const sourceId = await createSource(app, 'E')
      const topicId = recordId(await postApi(app, '/topics', { nombre: 'Tema E', slug: 'tema-e' }))

      const proposal = await postApi(app, '/proposals/with-topics', {
        proposal: { plan_id: 4_294_967_000, codigo: 'E-1', titulo: 'No se inserta', resumen: 'Falla FK' },
        topics: [{ tema_id: topicId }],
      })
      expect(proposal.status).toBe(409)

      const planId = await createPlan(app, electionId, partyId, 'E')
      const validProposal = await postApi(app, '/proposals/with-topics', {
        proposal: { plan_id: planId, codigo: 'E-2', titulo: 'Propuesta E', resumen: 'Resumen' },
        topics: [{ tema_id: topicId, es_principal: true }],
      })
      expect(validProposal.status).toBe(201)
      const proposalCount = await totalFor(app, '/proposals')
      const failedProposal = await postApi(app, '/proposals/with-topics', {
        proposal: { plan_id: planId, codigo: 'E-3', titulo: 'Rollback', resumen: 'Resumen' },
        topics: [{ tema_id: 4_294_967_000 }],
      })
      expect(failedProposal.status).toBe(409)
      expect(await totalFor(app, '/proposals')).toBe(proposalCount)

      const validPlan = await postApi(app, '/plans/with-sources', {
        plan: { eleccion_id: electionId, partido_id: partyId, titulo: 'Plan compuesto', version_documento: '2' },
        sources: [{ fuente_id: sourceId }],
      })
      expect(validPlan.status).toBe(201)
      const planCount = await totalFor(app, '/plans')
      const failedPlan = await postApi(app, '/plans/with-sources', {
        plan: { eleccion_id: electionId, partido_id: partyId, titulo: 'Rollback plan', version_documento: '3' },
        sources: [{ fuente_id: 4_294_967_000 }],
      })
      expect(failedPlan.status).toBe(409)
      expect(await totalFor(app, '/plans')).toBe(planCount)

      const validAntecedent = await postApi(app, '/antecedents/with-evidence', {
        antecedent: { candidato_id: candidateId, titulo: 'Antecedente E', descripcion: 'Descripción' },
        evidences: [{ fuente_id: sourceId, extracto_literal: 'Extracto' }],
      })
      expect(validAntecedent.status).toBe(201)
      const antecedentCount = await totalFor(app, '/antecedents')
      const failedAntecedent = await postApi(app, '/antecedents/with-evidence', {
        antecedent: { candidato_id: candidateId, titulo: 'Rollback antecedente', descripcion: 'Descripción' },
        evidences: [{ fuente_id: 4_294_967_000, extracto_literal: 'Extracto' }],
      })
      expect(failedAntecedent.status).toBe(409)
      expect(await totalFor(app, '/antecedents')).toBe(antecedentCount)

      const validConflict = await postApi(app, '/conflicts/with-sources', {
        conflict: { plan_id: planId, descripcion_conflicto: 'Conflicto E' },
        sources: [{ fuente_id: sourceId }],
      })
      expect(validConflict.status).toBe(201)
      const conflictCount = await totalFor(app, '/conflicts')
      const failedConflict = await postApi(app, '/conflicts/with-sources', {
        conflict: { candidato_id: candidateId, descripcion_conflicto: 'Rollback conflicto' },
        sources: [{ fuente_id: 4_294_967_000 }],
      })
      expect(failedConflict.status).toBe(409)
      expect(await totalFor(app, '/conflicts')).toBe(conflictCount)
    })
  })
})
