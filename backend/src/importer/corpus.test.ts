import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  calculateProcessingOrder,
  validateCorpusCollections,
} from './corpus.js'
import { corpusCollectionSchemas } from '../validation/corpusSchemas.js'

const manifest = {
  formatVersion: 1,
  targetSchema: 'prisma_electoral_bd',
  identifierField: 'externalId',
  identifierPolicy: 'immutable-case-sensitive',
  documentsDirectory: 'documents',
  collections: {
    elections: 'elections.json',
    parties: 'parties.json',
    candidates: 'candidates.json',
    candidacies: 'candidacies.json',
    governmentPlans: 'government_plans.json',
    topics: 'topics.json',
    sources: 'sources.json',
    proposals: 'proposals.json',
    proposalActions: 'proposal_actions.json',
    proposalIndicators: 'proposal_indicators.json',
    proposalTopics: 'proposal_topics.json',
    planSources: 'plan_sources.json',
    proposalEvidence: 'proposal_evidence.json',
    candidateEvidence: 'candidate_evidence.json',
    partyEvidence: 'party_evidence.json',
    antecedents: 'antecedents.json',
    antecedentEvidence: 'antecedent_evidence.json',
    documentaryConflicts: 'documentary_conflicts.json',
    conflictSources: 'conflict_sources.json',
  },
}

function emptyCollections(): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(corpusCollectionSchemas).map((name) => [name, []]),
  )
}

describe('esquema e integridad del corpus relacional', () => {
  it('valida las 19 colecciones vacías y mapea cero filas', () => {
    const result = validateCorpusCollections(manifest, emptyCollections())

    expect(result.errors).toEqual([])
    expect(Object.keys(result.counts)).toHaveLength(19)
    expect(Object.values(result.tableCounts).every((count) => count === 0)).toBe(true)
  })

  it('requiere identificadores externos de texto y rechaza IDs numéricos', () => {
    const collections = emptyCollections()
    collections.parties = [{ externalId: 7, name: 'Partido' }]
    const result = validateCorpusCollections(manifest, collections)

    expect(result.errors.some((error) => error.includes('parties.json:0.externalId'))).toBe(true)
  })

  it('resuelve relaciones solo por externalId exacto', () => {
    const collections = emptyCollections()
    collections.candidates = [{ externalId: 'candidate:one', fullName: 'Persona' }]
    collections.parties = [{ externalId: 'party:one', name: 'Partido' }]
    collections.elections = [{ externalId: 'election:one', name: 'Elección' }]
    collections.candidacies = [{
      externalId: 'candidacy:one',
      electionId: 'election:one',
      candidateId: 'candidate:one',
      partyId: 'party:missing',
      office: 'Cargo',
    }]
    const result = validateCorpusCollections(manifest, collections)

    expect(result.errors).toContain(
      'candidacies.json[externalId=candidacy:one].partyId: no existe parties.json[externalId=party:missing].',
    )
  })

  it('exige citas literales en evidencias', () => {
    const collections = emptyCollections()
    collections.sources = [{ externalId: 'source:one', nature: 'OFICIAL', title: 'Documento' }]
    collections.proposals = [{
      externalId: 'proposal:one',
      planId: 'plan:one',
      code: 'P-1',
      title: 'Propuesta',
      summary: 'Resumen',
    }]
    collections.government_plans = [{
      externalId: 'plan:one',
      electionId: 'election:one',
      partyId: 'party:one',
      title: 'Plan',
    }]
    collections.elections = [{ externalId: 'election:one', name: 'Elección' }]
    collections.parties = [{ externalId: 'party:one', name: 'Partido' }]
    collections.proposal_evidence = [{
      externalId: 'evidence:one',
      proposalId: 'proposal:one',
      sourceId: 'source:one',
      literalExcerpt: '',
    }]
    const result = validateCorpusCollections(manifest, collections)

    expect(result.errors.some((error) => error.includes('proposal_evidence.json:0.literalExcerpt'))).toBe(true)
  })

  it('aplica las reglas de página, ruta documental y entidad única del conflicto', () => {
    const evidence = corpusCollectionSchemas.proposal_evidence.safeParse([{
      externalId: 'evidence:one',
      proposalId: 'proposal:one',
      sourceId: 'source:one',
      literalExcerpt: 'Cita literal',
      pdfPageStart: 8,
      pdfPageEnd: 3,
    }])
    const sources = corpusCollectionSchemas.sources.safeParse([{
      externalId: 'source:one',
      nature: 'OFICIAL',
      title: 'Documento',
      documentPath: 'documents/../../outside.pdf',
    }])
    const conflicts = corpusCollectionSchemas.documentary_conflicts.safeParse([{
      externalId: 'conflict:one',
      description: 'Descripción',
    }])

    expect(evidence.success).toBe(false)
    expect(sources.success).toBe(false)
    expect(conflicts.success).toBe(false)
  })

  it('detecta duplicados incompatibles con índices únicos SQL', () => {
    const collections = emptyCollections()
    collections.parties = [
      { externalId: 'party:one', name: 'Partido' },
      { externalId: 'party:two', name: 'Partido' },
    ]
    const result = validateCorpusCollections(manifest, collections)

    expect(result.errors.some((error) => error.includes('uq_partidos_nombre'))).toBe(true)
  })

  it('distingue los ENUM de verificación específicos por tabla', () => {
    const plan = corpusCollectionSchemas.government_plans.safeParse([{
      externalId: 'plan:one',
      electionId: 'election:one',
      partyId: 'party:one',
      title: 'Plan',
      verificationStatus: 'VERIFICADO',
    }])
    const proposal = corpusCollectionSchemas.proposals.safeParse([{
      externalId: 'proposal:one',
      planId: 'plan:one',
      code: 'P-1',
      title: 'Propuesta',
      summary: 'Resumen',
      verificationStatus: 'VERIFICADA',
    }])

    expect(plan.success).toBe(true)
    expect(proposal.success).toBe(true)
  })

  it('rechaza colecciones faltantes y manifiestos inconsistentes', () => {
    const collections = emptyCollections()
    delete collections.parties
    const missing = validateCorpusCollections(manifest, collections)
    expect(missing.errors.some((error) => error.includes('parties.json: archivo inexistente'))).toBe(true)

    const inconsistentManifest = {
      ...manifest,
      collections: { ...manifest.collections, parties: 'organizations.json' },
    }
    const inconsistent = validateCorpusCollections(inconsistentManifest, emptyCollections())
    expect(inconsistent.errors.some((error) =>
      error.includes('manifest.json') && error.includes('parties'))).toBe(true)
  })

  it('marca referencias ambiguas y inexistentes por externalId', () => {
    const collections = emptyCollections()
    collections.candidates = [
      { externalId: 'candidate:one', fullName: 'Persona Uno' },
      { externalId: 'candidate:one', fullName: 'Persona Dos' },
    ]
    collections.elections = [{ externalId: 'election:one', name: 'Elección' }]
    collections.parties = [{ externalId: 'party:one', name: 'Partido' }]
    collections.candidacies = [{
      externalId: 'candidacy:one',
      electionId: 'election:one',
      candidateId: 'candidate:one',
      partyId: 'party:missing',
      office: 'Presidencia',
    }]
    const result = validateCorpusCollections(manifest, collections)

    expect(result.incorrectReferences.some((reference) =>
      reference.field === 'candidateId' && reference.status === 'ambiguous')).toBe(true)
    expect(result.incorrectReferences.some((reference) =>
      reference.field === 'partyId' && reference.status === 'missing')).toBe(true)
  })

  it('calcula un orden determinista y permite detectar ciclos internos', () => {
    const first = calculateProcessingOrder()
    const second = calculateProcessingOrder()
    expect(first.order).toEqual(second.order)
    expect(first.order.indexOf('elections')).toBeLessThan(first.order.indexOf('candidacies'))
    expect(first.order.indexOf('government_plans')).toBeLessThan(first.order.indexOf('proposals'))

    const collections = emptyCollections()
    collections.topics = [
      { externalId: 'topic:a', parentTopicId: 'topic:b', name: 'A', slug: 'a' },
      { externalId: 'topic:b', parentTopicId: 'topic:a', name: 'B', slug: 'b' },
    ]
    const result = validateCorpusCollections(manifest, collections)
    expect(result.errors.some((error) => error.includes('ciclo de tema padre'))).toBe(true)
  })

  it('genera una simulación reproducible sin habilitar escrituras', () => {
    const collections = emptyCollections()
    collections.elections = [{ externalId: 'election:one', name: 'Elección sintética' }]
    collections.parties = [{ externalId: 'party:one', name: 'Partido sintético' }]
    collections.candidates = [{ externalId: 'candidate:one', fullName: 'Persona sintética' }]
    collections.candidacies = [{
      externalId: 'candidacy:one',
      electionId: 'election:one',
      candidateId: 'candidate:one',
      partyId: 'party:one',
      office: 'Presidencia',
    }]

    const first = validateCorpusCollections(manifest, collections)
    const second = validateCorpusCollections(manifest, collections)
    expect(first.errors).toEqual([])
    expect(first.validRecords).toBe(4)
    expect(first.invalidRecords).toBe(0)
    expect(first.operations).toEqual(second.operations)
    expect(first.resolvedReferences).toHaveLength(3)
  })

  it('valida el fixture sintético publicado en la guía de carga manual', async () => {
    const guide = await readFile(new URL('../../../corpus/GUIA-CARGA-MANUAL.md', import.meta.url), 'utf8')
    const fixture = guide.match(
      /## Ejemplo de flujo completo \(fixture ficticio\)[\s\S]*?```json\r?\n([\s\S]*?)\r?\n```/,
    )?.[1]
    expect(fixture).toBeDefined()

    const result = validateCorpusCollections(manifest, JSON.parse(fixture!) as Record<string, unknown>)
    expect(result.errors).toEqual([])
    expect(result.invalidRecords).toBe(0)
    expect(result.resolvedReferences.length).toBeGreaterThan(0)
  })

})
