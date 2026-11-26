import { corpusCollectionSchemas, corpusManifestSchema, type CorpusCollectionName } from '../validation/corpusSchemas.js'

export const collectionFiles = {
  elections: 'elections.json',
  parties: 'parties.json',
  candidates: 'candidates.json',
  candidacies: 'candidacies.json',
  government_plans: 'government_plans.json',
  topics: 'topics.json',
  sources: 'sources.json',
  proposals: 'proposals.json',
  proposal_actions: 'proposal_actions.json',
  proposal_indicators: 'proposal_indicators.json',
  proposal_topics: 'proposal_topics.json',
  plan_sources: 'plan_sources.json',
  proposal_evidence: 'proposal_evidence.json',
  candidate_evidence: 'candidate_evidence.json',
  party_evidence: 'party_evidence.json',
  antecedents: 'antecedents.json',
  antecedent_evidence: 'antecedent_evidence.json',
  documentary_conflicts: 'documentary_conflicts.json',
  conflict_sources: 'conflict_sources.json',
} as const satisfies Record<CorpusCollectionName, string>

const tableNames: Record<CorpusCollectionName, string> = {
  elections: 'elecciones',
  parties: 'partidos_politicos',
  candidates: 'candidatos',
  candidacies: 'candidaturas',
  government_plans: 'planes_gobierno',
  topics: 'temas',
  sources: 'fuentes',
  proposals: 'propuestas',
  proposal_actions: 'propuesta_acciones',
  proposal_indicators: 'propuesta_indicadores',
  proposal_topics: 'propuesta_tema',
  plan_sources: 'plan_fuente',
  proposal_evidence: 'propuesta_evidencia',
  candidate_evidence: 'candidato_evidencia',
  party_evidence: 'partido_evidencia',
  antecedents: 'antecedentes',
  antecedent_evidence: 'antecedente_evidencia',
  documentary_conflicts: 'conflictos_documentales',
  conflict_sources: 'conflicto_fuente',
}

type CorpusRecord = Record<string, unknown> & { externalId: string }
type ValidCollections = Record<CorpusCollectionName, CorpusRecord[]>

export type CorpusValidation = {
  errors: string[]
  counts: Record<string, number>
  tableCounts: Record<string, number>
}

function formatZodIssues(file: string, issues: Array<{ path: PropertyKey[]; message: string }>) {
  return issues.map(({ path, message }) => {
    const field = path.map(String).join('.') || '<raíz>'
    return `${file}:${field}: ${message}`
  })
}

function duplicateKeyErrors(
  label: string,
  records: CorpusRecord[],
  keyFor: (record: CorpusRecord) => string | undefined,
) {
  const seen = new Set<string>()
  const errors: string[] = []
  for (const record of records) {
    const key = keyFor(record)
    if (key === undefined) continue
    if (seen.has(key)) errors.push(`${label}[externalId=${record.externalId}]: clave duplicada ${key}.`)
    seen.add(key)
  }
  return errors
}

function getString(record: CorpusRecord, field: string) {
  const value = record[field]
  return typeof value === 'string' ? value : undefined
}

function getBoolean(record: CorpusRecord, field: string) {
  return record[field] === true
}

function addReferenceError(
  sourceFile: string,
  record: CorpusRecord,
  field: string,
  targetName: CorpusCollectionName,
  known: ReadonlySet<string>,
  errors: string[],
) {
  const reference = getString(record, field)
  if (reference !== undefined && !known.has(reference)) {
    errors.push(`${sourceFile}[externalId=${record.externalId}].${field}: no existe ${targetName}.json[externalId=${reference}].`)
  }
}

function keyOf(record: CorpusRecord, fields: string[]) {
  const values = fields.map((field) => record[field])
  if (values.some((value) => value === undefined || value === null)) return undefined
  return JSON.stringify(values)
}

function validateExternalIds(collections: ValidCollections, errors: string[]) {
  for (const name of Object.keys(collectionFiles) as CorpusCollectionName[]) {
    const seen = new Set<string>()
    for (const record of collections[name]) {
      if (seen.has(record.externalId)) {
        errors.push(`${collectionFiles[name]}[externalId=${record.externalId}].externalId: identificador externo duplicado.`)
      }
      seen.add(record.externalId)
    }
  }
}

function validateReferences(collections: ValidCollections, errors: string[]) {
  const ids = Object.fromEntries(
    (Object.keys(collectionFiles) as CorpusCollectionName[])
      .map((name) => [name, new Set(collections[name].map(({ externalId }) => externalId))]),
  ) as Record<CorpusCollectionName, Set<string>>

  const relationFields: Array<[CorpusCollectionName, string, CorpusCollectionName]> = [
    ['candidacies', 'electionId', 'elections'],
    ['candidacies', 'candidateId', 'candidates'],
    ['candidacies', 'partyId', 'parties'],
    ['government_plans', 'electionId', 'elections'],
    ['government_plans', 'partyId', 'parties'],
    ['topics', 'parentTopicId', 'topics'],
    ['proposals', 'planId', 'government_plans'],
    ['proposal_actions', 'proposalId', 'proposals'],
    ['proposal_indicators', 'proposalId', 'proposals'],
    ['proposal_topics', 'proposalId', 'proposals'],
    ['proposal_topics', 'topicId', 'topics'],
    ['plan_sources', 'planId', 'government_plans'],
    ['plan_sources', 'sourceId', 'sources'],
    ['proposal_evidence', 'proposalId', 'proposals'],
    ['proposal_evidence', 'sourceId', 'sources'],
    ['candidate_evidence', 'candidateId', 'candidates'],
    ['candidate_evidence', 'sourceId', 'sources'],
    ['party_evidence', 'partyId', 'parties'],
    ['party_evidence', 'sourceId', 'sources'],
    ['antecedents', 'candidateId', 'candidates'],
    ['antecedent_evidence', 'antecedentId', 'antecedents'],
    ['antecedent_evidence', 'sourceId', 'sources'],
    ['conflict_sources', 'conflictId', 'documentary_conflicts'],
    ['conflict_sources', 'sourceId', 'sources'],
  ]
  for (const [source, field, target] of relationFields) {
    for (const record of collections[source]) {
      addReferenceError(collectionFiles[source], record, field, target, ids[target], errors)
    }
  }

  const conflictTargets: Array<[string, CorpusCollectionName]> = [
    ['proposalId', 'proposals'],
    ['antecedentId', 'antecedents'],
    ['candidateId', 'candidates'],
    ['partyId', 'parties'],
    ['planId', 'government_plans'],
  ]
  for (const conflict of collections.documentary_conflicts) {
    const targets = conflictTargets.filter(([field]) => getString(conflict, field) !== undefined)
    if (targets.length !== 1) {
      errors.push(`documentary_conflicts.json[externalId=${conflict.externalId}]: debe referenciar exactamente una entidad afectada.`)
    }
    for (const [field, target] of targets) {
      addReferenceError('documentary_conflicts.json', conflict, field, target, ids[target], errors)
    }
  }
}

function validateSqlUniqueConstraints(collections: ValidCollections) {
  const errors: string[] = []
  const add = (name: CorpusCollectionName, fields: string[], label: string) => {
    errors.push(...duplicateKeyErrors(`${collectionFiles[name]} ${label}`, collections[name], (record) => keyOf(record, fields)))
  }

  add('parties', ['name'], 'uq_partidos_nombre')
  add('parties', ['acronym'], 'uq_partidos_siglas')
  add('candidacies', ['electionId', 'candidateId', 'office'], 'uq_candidatura_persona_cargo')
  add('topics', ['slug'], 'uq_temas_slug')
  add('proposals', ['planId', 'code'], 'uq_propuestas_plan_codigo')
  add('proposal_topics', ['proposalId', 'topicId'], 'PRIMARY KEY')
  add('plan_sources', ['planId', 'sourceId'], 'uq_plan_fuente')
  add('conflict_sources', ['conflictId', 'sourceId', 'pdfPage'], 'uq_conflicto_fuente_pagina')

  const elections = collections.elections.filter((record) => record.votingDate != null)
  errors.push(...duplicateKeyErrors('elections.json uq_elecciones_nombre_fecha', elections, (record) =>
    keyOf(record, ['name', 'votingDate'])))
  errors.push(...duplicateKeyErrors('government_plans.json uq_plan_partido_eleccion_version', collections.government_plans, (record) =>
    keyOf(record, ['electionId', 'partyId', 'documentVersion']) ??
      keyOf({ ...record, documentVersion: '1' }, ['electionId', 'partyId', 'documentVersion'])))
  errors.push(...duplicateKeyErrors('proposal_actions.json uq_accion_propuesta_orden', collections.proposal_actions, (record) =>
    keyOf({ ...record, order: record.order ?? 1 }, ['proposalId', 'order'])))

  const principalTopicCounts = new Map<string, number>()
  for (const record of collections.proposal_topics) {
    if (!getBoolean(record, 'isPrimary')) continue
    const proposalId = getString(record, 'proposalId')
    if (!proposalId) continue
    const count = (principalTopicCounts.get(proposalId) ?? 0) + 1
    principalTopicCounts.set(proposalId, count)
    if (count > 1) errors.push(`proposal_topics.json[externalId=${record.externalId}]: más de un tema principal para proposalId=${proposalId}.`)
  }

  const principalEvidenceKeys = [
    ['proposal_evidence', ['proposalId']],
    ['candidate_evidence', ['candidateId', 'supportedData']],
    ['party_evidence', ['partyId', 'supportedData']],
    ['antecedent_evidence', ['antecedentId']],
  ] as const
  for (const [name, fields] of principalEvidenceKeys) {
    const collection = collections[name]
    const principal = collection.filter((record) =>
      name === 'proposal_evidence' || name === 'antecedent_evidence'
        ? record.evidenceRole === 'PRINCIPAL'
        : getBoolean(record, 'isPrimary'),
    )
    errors.push(...duplicateKeyErrors(`${collectionFiles[name]} uq_evidencia_principal`, principal, (record) =>
      keyOf(record, [...fields])))
  }

  return errors
}

export function validateCorpusCollections(
  manifestInput: unknown,
  collectionInput: Record<string, unknown>,
): CorpusValidation {
  const errors: string[] = []
  const manifest = corpusManifestSchema.safeParse(manifestInput)
  if (!manifest.success) errors.push(...formatZodIssues('manifest.json', manifest.error.issues))

  const parsed: Partial<Record<CorpusCollectionName, CorpusRecord[]>> = {}
  for (const name of Object.keys(collectionFiles) as CorpusCollectionName[]) {
    const result = corpusCollectionSchemas[name].safeParse(collectionInput[name])
    if (!result.success) {
      errors.push(...formatZodIssues(collectionFiles[name], result.error.issues))
    } else {
      parsed[name] = result.data as CorpusRecord[]
    }
  }
  const extraCollectionNames = Object.keys(collectionInput)
    .filter((name) => !Object.hasOwn(collectionFiles, name))
  for (const name of extraCollectionNames) errors.push(`Colección no reconocida: ${name}.`)
  if (errors.length > 0) return { errors, counts: {}, tableCounts: {} }

  const collections = parsed as ValidCollections
  validateExternalIds(collections, errors)
  validateReferences(collections, errors)
  errors.push(...validateSqlUniqueConstraints(collections))

  const counts = Object.fromEntries(
    (Object.keys(collectionFiles) as CorpusCollectionName[])
      .map((name) => [name, collections[name].length]),
  )
  const tableCounts = Object.fromEntries(
    (Object.keys(collectionFiles) as CorpusCollectionName[])
      .map((name) => [tableNames[name], collections[name].length]),
  )
  return { errors, counts, tableCounts }
}
