import {
  corpusManifestSchema,
  corpusRecordSchemas,
  type CorpusCollectionName,
} from '../validation/corpusSchemas.js'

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

export type CorpusDiagnostic = {
  severity: 'error' | 'warning'
  collection: string
  recordId?: string
  field: string
  value?: unknown
  message: string
}

export type CorpusDuplicate = {
  collection: string
  recordId: string
  field: string
  value: string
}

export type CorpusReferenceResolution = {
  collection: string
  recordId: string
  field: string
  targetCollection: CorpusCollectionName
  externalId: string
  status: 'resolved' | 'missing' | 'ambiguous'
}

export type CorpusOperation = {
  collection: CorpusCollectionName
  table: string
  operation: 'insert'
  count: number
}

export type CorpusValidation = {
  errors: string[]
  warnings: string[]
  diagnostics: CorpusDiagnostic[]
  duplicates: CorpusDuplicate[]
  resolvedReferences: CorpusReferenceResolution[]
  incorrectReferences: CorpusReferenceResolution[]
  validRecords: number
  invalidRecords: number
  operations: CorpusOperation[]
  processingOrder: CorpusCollectionName[]
  tableProcessingOrder: string[]
  dependencyCycles: CorpusCollectionName[][]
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

function detectTopicCycles(collection: CorpusRecord[]) {
  const byId = new Map(collection.map((record) => [record.externalId, record]))
  const cycles: string[][] = []
  const visited = new Set<string>()
  const active = new Set<string>()
  const trail: string[] = []

  function visit(id: string) {
    if (active.has(id)) {
      const start = trail.indexOf(id)
      if (start >= 0) cycles.push([...trail.slice(start), id])
      return
    }
    if (visited.has(id)) return
    active.add(id)
    trail.push(id)
    const parentId = getString(byId.get(id) ?? {} as CorpusRecord, 'parentTopicId')
    if (parentId && byId.has(parentId)) visit(parentId)
    trail.pop()
    active.delete(id)
    visited.add(id)
  }

  for (const record of collection) visit(record.externalId)
  return cycles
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

const processingDependencies: Record<CorpusCollectionName, readonly CorpusCollectionName[]> = {
  elections: [],
  parties: [],
  candidates: [],
  topics: ['topics'],
  sources: [],
  candidacies: ['elections', 'candidates', 'parties'],
  government_plans: ['elections', 'parties'],
  proposals: ['government_plans'],
  proposal_actions: ['proposals'],
  proposal_indicators: ['proposals'],
  proposal_topics: ['proposals', 'topics'],
  plan_sources: ['government_plans', 'sources'],
  proposal_evidence: ['proposals', 'sources'],
  candidate_evidence: ['candidates', 'sources'],
  party_evidence: ['parties', 'sources'],
  antecedents: ['candidates'],
  antecedent_evidence: ['antecedents', 'sources'],
  documentary_conflicts: [
    'proposals', 'antecedents', 'candidates', 'parties', 'government_plans',
  ],
  conflict_sources: ['documentary_conflicts', 'sources'],
}

export function calculateProcessingOrder(): {
  order: CorpusCollectionName[]
  tableOrder: string[]
  cycles: CorpusCollectionName[][]
} {
  const names = Object.keys(collectionFiles) as CorpusCollectionName[]
  const dependencyMap = new Map<CorpusCollectionName, Set<CorpusCollectionName>>()
  for (const name of names) {
    dependencyMap.set(
      name,
      new Set(processingDependencies[name].filter((dependency) => dependency !== name)),
    )
  }

  const remaining = new Set(names)
  const order: CorpusCollectionName[] = []
  while (remaining.size > 0) {
    const ready = names
      .filter((name) => remaining.has(name))
      .filter((name) => [...(dependencyMap.get(name) ?? [])].every((dependency) => !remaining.has(dependency)))
      .sort((a, b) => a.localeCompare(b))
    if (ready.length === 0) break
    for (const name of ready) {
      remaining.delete(name)
      order.push(name)
    }
  }

  const cycles: CorpusCollectionName[][] = []
  if (remaining.size > 0) {
    for (const name of [...remaining].sort((a, b) => a.localeCompare(b))) {
      cycles.push([name])
    }
  }
  return {
    order,
    tableOrder: order.map((name) => tableNames[name]),
    cycles,
  }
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
  const warnings: string[] = []
  const diagnostics: CorpusDiagnostic[] = []
  const duplicates: CorpusDuplicate[] = []
  const manifest = corpusManifestSchema.safeParse(manifestInput)
  if (!manifest.success) {
    for (const issue of manifest.error.issues) {
      const field = issue.path.map(String).join('.') || '<raíz>'
      const message = `manifest.json:${field}: ${issue.message}`
      errors.push(message)
      diagnostics.push({
        severity: 'error',
        collection: 'manifest',
        field,
        value: undefined,
        message: issue.message,
      })
    }
  } else {
    const manifestCollections = manifest.data.collections as Record<string, unknown>
    const manifestNameToFile: Record<CorpusCollectionName, string> = {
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
    }
    const manifestFileKey: Record<CorpusCollectionName, keyof typeof manifestCollections> = {
      elections: 'elections',
      parties: 'parties',
      candidates: 'candidates',
      candidacies: 'candidacies',
      government_plans: 'governmentPlans',
      topics: 'topics',
      sources: 'sources',
      proposals: 'proposals',
      proposal_actions: 'proposalActions',
      proposal_indicators: 'proposalIndicators',
      proposal_topics: 'proposalTopics',
      plan_sources: 'planSources',
      proposal_evidence: 'proposalEvidence',
      candidate_evidence: 'candidateEvidence',
      party_evidence: 'partyEvidence',
      antecedents: 'antecedents',
      antecedent_evidence: 'antecedentEvidence',
      documentary_conflicts: 'documentaryConflicts',
      conflict_sources: 'conflictSources',
    }
    for (const name of Object.keys(collectionFiles) as CorpusCollectionName[]) {
      const declared = manifestCollections[manifestFileKey[name]]
      if (declared !== manifestNameToFile[name]) {
        const message = `manifest.json.collections.${String(manifestFileKey[name])}: debe declarar ${manifestNameToFile[name]}.`
        errors.push(message)
        diagnostics.push({
          severity: 'error',
          collection: 'manifest',
          field: `collections.${String(manifestFileKey[name])}`,
          value: declared,
          message: `Debe declarar ${manifestNameToFile[name]}.`,
        })
      }
    }
  }

  const parsed: Partial<Record<CorpusCollectionName, CorpusRecord[]>> = {}
  const counts: Record<string, number> = {}
  let validRecords = 0
  let invalidRecords = 0
  for (const name of Object.keys(collectionFiles) as CorpusCollectionName[]) {
    const rawCollection = collectionInput[name]
    if (!Object.hasOwn(collectionInput, name)) {
      const message = `${collectionFiles[name]}: archivo inexistente o colección ausente.`
      errors.push(message)
      diagnostics.push({
        severity: 'error',
        collection: collectionFiles[name],
        field: '<raíz>',
        message: 'Archivo inexistente o colección ausente.',
      })
      counts[name] = 0
      continue
    }
    if (!Array.isArray(rawCollection)) {
      const message = `${collectionFiles[name]}:<raíz>: debe ser un arreglo JSON.`
      errors.push(message)
      diagnostics.push({
        severity: 'error',
        collection: collectionFiles[name],
        field: '<raíz>',
        value: rawCollection,
        message: 'Debe ser un arreglo JSON.',
      })
      invalidRecords += 1
      counts[name] = 0
      continue
    }

    counts[name] = rawCollection.length
    const valid: CorpusRecord[] = []
    for (const [index, rawRecord] of rawCollection.entries()) {
      const recordId = typeof rawRecord === 'object' && rawRecord !== null &&
        'externalId' in rawRecord && typeof rawRecord.externalId === 'string'
        ? rawRecord.externalId
        : `<índice ${index}>`
      const result = corpusRecordSchemas[name].safeParse(rawRecord)
      if (!result.success) {
        invalidRecords += 1
        for (const issue of result.error.issues) {
          const field = issue.path.map(String).join('.') || '<raíz>'
          const value = typeof rawRecord === 'object' && rawRecord !== null &&
            field !== '<raíz>' && field in rawRecord
            ? (rawRecord as Record<string, unknown>)[field]
            : rawRecord
          const message = `${collectionFiles[name]}:${index}.${field}: ${issue.message} | Registro: ${recordId}`
          errors.push(message)
          diagnostics.push({
            severity: 'error',
            collection: collectionFiles[name],
            recordId,
            field,
            value,
            message: issue.message,
          })
        }
      } else {
        validRecords += 1
        valid.push(result.data as CorpusRecord)
      }
    }
    parsed[name] = valid
  }
  const extraCollectionNames = Object.keys(collectionInput)
    .filter((name) => !Object.hasOwn(collectionFiles, name))
  for (const name of extraCollectionNames) {
    const message = `Colección no reconocida: ${name}.`
    errors.push(message)
    diagnostics.push({
      severity: 'error',
      collection: name,
      field: '<raíz>',
      message: 'Colección no reconocida.',
    })
  }
  if (errors.length > 0 && validRecords === 0 && invalidRecords === 0) {
    // Continue with empty parsed collections when structural manifest/file errors exist.
  }
  for (const name of Object.keys(collectionFiles) as CorpusCollectionName[]) {
    parsed[name] ??= []
  }

  const collections = parsed as ValidCollections
  validateExternalIds(collections, errors)
  for (const name of Object.keys(collectionFiles) as CorpusCollectionName[]) {
    const seen = new Map<string, string>()
    const rawCollection = collectionInput[name]
    if (!Array.isArray(rawCollection)) continue
    for (const record of rawCollection) {
      if (typeof record !== 'object' || record === null || !('externalId' in record) ||
          typeof record.externalId !== 'string') continue
      if (seen.has(record.externalId)) {
        duplicates.push({
          collection: collectionFiles[name],
          recordId: record.externalId,
          field: 'externalId',
          value: record.externalId,
        })
      } else {
        seen.set(record.externalId, record.externalId)
      }
    }
  }
  validateReferences(collections, errors)
  errors.push(...validateSqlUniqueConstraints(collections))

  const tableCounts = Object.fromEntries(
    (Object.keys(collectionFiles) as CorpusCollectionName[])
      .map((name) => [tableNames[name], counts[name] ?? 0]),
  )

  for (const [name, records] of Object.entries(collections) as Array<[CorpusCollectionName, CorpusRecord[]]>) {
    if (counts[name] === undefined) counts[name] = records.length
  }

  const topicCycleIds = detectTopicCycles(collections.topics)
  for (const cycle of topicCycleIds) {
    const message = `topics.json: ciclo de tema padre detectado: ${cycle.join(' -> ')}.`
    errors.push(message)
    diagnostics.push({
      severity: 'error',
      collection: 'topics.json',
      field: 'parentTopicId',
      value: cycle,
      message: 'Ciclo de tema padre detectado.',
    })
  }

  const ids = Object.fromEntries(
    (Object.keys(collectionFiles) as CorpusCollectionName[])
      .map((name) => [name, new Map<string, number>()]),
  ) as Record<CorpusCollectionName, Map<string, number>>
  for (const name of Object.keys(collectionFiles) as CorpusCollectionName[]) {
    for (const record of collections[name]) {
      ids[name].set(record.externalId, (ids[name].get(record.externalId) ?? 0) + 1)
    }
  }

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

  const resolvedReferences: CorpusReferenceResolution[] = []
  const incorrectReferences: CorpusReferenceResolution[] = []
  for (const [source, field, target] of relationFields) {
    for (const record of collections[source]) {
      const externalId = getString(record, field)
      if (externalId === undefined) continue
      const occurrenceCount = ids[target].get(externalId) ?? 0
      const resolution: CorpusReferenceResolution = {
        collection: collectionFiles[source],
        recordId: record.externalId,
        field,
        targetCollection: target,
        externalId,
        status: occurrenceCount === 1 ? 'resolved' : occurrenceCount === 0 ? 'missing' : 'ambiguous',
      }
      if (resolution.status === 'resolved') resolvedReferences.push(resolution)
      else incorrectReferences.push(resolution)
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
    for (const [field, target] of conflictTargets) {
      const externalId = getString(conflict, field)
      if (externalId === undefined) continue
      const occurrenceCount = ids[target].get(externalId) ?? 0
      const resolution: CorpusReferenceResolution = {
        collection: 'documentary_conflicts.json',
        recordId: conflict.externalId,
        field,
        targetCollection: target,
        externalId,
        status: occurrenceCount === 1 ? 'resolved' : occurrenceCount === 0 ? 'missing' : 'ambiguous',
      }
      if (resolution.status === 'resolved') resolvedReferences.push(resolution)
      else incorrectReferences.push(resolution)
    }
  }

  const processing = calculateProcessingOrder()
  const operations: CorpusOperation[] = processing.order.map((name) => ({
    collection: name,
    table: tableNames[name],
    operation: 'insert',
    count: counts[name] ?? 0,
  }))

  for (const resolution of incorrectReferences) {
    const message = `${resolution.collection}[externalId=${resolution.recordId}] .${resolution.field}: referencia ${resolution.status === 'ambiguous' ? 'ambigua' : 'inexistente'} ${resolution.targetCollection}.json[externalId=${resolution.externalId}].`
    if (!errors.includes(message)) {
      errors.push(message)
      diagnostics.push({
        severity: 'error',
        collection: resolution.collection,
        recordId: resolution.recordId,
        field: resolution.field,
        value: resolution.externalId,
        message: resolution.status === 'ambiguous'
          ? `La referencia es ambigua en ${resolution.targetCollection}.`
          : `No se encontró la referencia en ${resolution.targetCollection}.`,
      })
    }
  }

  return {
    errors,
    warnings,
    diagnostics,
    duplicates,
    resolvedReferences,
    incorrectReferences,
    validRecords,
    invalidRecords,
    operations,
    processingOrder: processing.order,
    tableProcessingOrder: processing.tableOrder,
    dependencyCycles: processing.cycles,
    counts,
    tableCounts,
  }
}
