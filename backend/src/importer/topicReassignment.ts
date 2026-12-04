import {
  topicCatalog,
  resolveCatalogTopic,
} from './topicCatalog.js'

export type ExistingTopic = {
  externalId: string
  dimension: string
  nombre: string
}

export type TopicAssignment = {
  sourceExternalId: string
  sourceDimension: string
  sourceName: string
  targetExternalId: string
  method: 'EXACTO' | 'ALIAS' | 'IA'
}

export type ExistingTopicRelation = {
  externalId: string
  propuesta_ref: string
  tema_ref: string
  es_principal: boolean
}

export function mapKnownTopics(topics: readonly ExistingTopic[]) {
  const mapped: TopicAssignment[] = []
  const unmapped: ExistingTopic[] = []

  for (const topic of topics) {
    const resolved = resolveCatalogTopic(topic.nombre)
    if (!resolved) {
      unmapped.push(topic)
      continue
    }
    mapped.push({
      sourceExternalId: topic.externalId,
      sourceDimension: topic.dimension,
      sourceName: topic.nombre,
      targetExternalId: resolved.externalId,
      method: topic.nombre === resolved.nombre ? 'EXACTO' : 'ALIAS',
    })
  }

  return { mapped, unmapped }
}

export function buildCatalogTopicReassignment(
  existingTopics: readonly ExistingTopic[],
  existingRelations: readonly ExistingTopicRelation[],
  assignments: readonly TopicAssignment[],
) {
  const topicIds = new Set(existingTopics.map(({ externalId }) => externalId))
  const assignmentBySource = new Map<string, TopicAssignment>()
  for (const assignment of assignments) {
    if (!topicIds.has(assignment.sourceExternalId)) {
      throw new Error(`El mapeo contiene un tema de origen desconocido: ${assignment.sourceExternalId}.`)
    }
    if (assignmentBySource.has(assignment.sourceExternalId)) {
      throw new Error(`El tema ${assignment.sourceExternalId} tiene más de un mapeo.`)
    }
    if (!topicCatalog.some(({ externalId }) => externalId === assignment.targetExternalId)) {
      throw new Error(`El destino ${assignment.targetExternalId} no pertenece al catálogo fijo.`)
    }
    assignmentBySource.set(assignment.sourceExternalId, assignment)
  }

  const missing = existingTopics.filter(({ externalId }) => !assignmentBySource.has(externalId))
  if (missing.length > 0) {
    throw new Error(`Faltan mapeos para: ${missing.map(({ externalId }) => externalId).join(', ')}.`)
  }

  const relationsByProposal = new Map<string, ExistingTopicRelation[]>()
  for (const relation of existingRelations) {
    if (!topicIds.has(relation.tema_ref)) {
      throw new Error(`La relación ${relation.externalId} referencia un tema desconocido.`)
    }
    const relations = relationsByProposal.get(relation.propuesta_ref) ?? []
    relations.push(relation)
    relationsByProposal.set(relation.propuesta_ref, relations)
  }

  const reassignedRelations: ExistingTopicRelation[] = []
  for (const [proposalId, relations] of relationsByProposal) {
    const merged = new Map<string, ExistingTopicRelation>()
    for (const relation of relations) {
      const assignment = assignmentBySource.get(relation.tema_ref)!
      const existing = merged.get(assignment.targetExternalId)
      if (existing) {
        existing.es_principal ||= relation.es_principal
      } else {
        merged.set(assignment.targetExternalId, {
          externalId: `propuesta-tema:${proposalId}:${assignment.targetExternalId}`,
          propuesta_ref: proposalId,
          tema_ref: assignment.targetExternalId,
          es_principal: relation.es_principal,
        })
      }
    }
    const mapped = [...merged.values()]
    const principalCount = mapped.filter(({ es_principal }) => es_principal).length
    if (mapped.length < 1 || mapped.length > 3 || principalCount !== 1) {
      throw new Error(
        `La propuesta ${proposalId} quedaría con ${mapped.length} temas y ${principalCount} principales; se requiere 1–3 y exactamente uno principal.`,
      )
    }
    reassignedRelations.push(...mapped)
  }

  return {
    topics: topicCatalog.map((topic) => ({ ...topic })),
    proposalTopics: reassignedRelations,
  }
}
