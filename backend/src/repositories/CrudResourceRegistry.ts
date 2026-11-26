import {
  antecedentCreateSchema, antecedentEvidenceCreateSchema, antecedentEvidenceUpdateSchema, antecedentUpdateSchema,
  candidateCreateSchema, candidateEvidenceCreateSchema, candidateEvidenceUpdateSchema, candidateUpdateSchema,
  candidacyCreateSchema, candidacyUpdateSchema, conflictSourceCreateSchema, conflictSourceUpdateSchema,
  documentaryConflictCreateSchema, documentaryConflictUpdateSchema, electionCreateSchema, electionUpdateSchema,
  governmentPlanCreateSchema, governmentPlanUpdateSchema, partyCreateSchema, partyEvidenceCreateSchema,
  partyEvidenceUpdateSchema, partyUpdateSchema, planSourceCreateSchema, planSourceUpdateSchema,
  proposalActionCreateSchema, proposalActionUpdateSchema, proposalCreateSchema, proposalEvidenceCreateSchema,
  proposalEvidenceUpdateSchema, proposalIndicatorCreateSchema, proposalIndicatorUpdateSchema,
  proposalTopicCreateSchema, proposalTopicUpdateSchema, proposalUpdateSchema, sourceCreateSchema,
  sourceUpdateSchema, topicCreateSchema, topicUpdateSchema,
} from '../validation/databaseSchemas.js'
import type { ZodType } from 'zod'

export type CrudResourceDefinition = {
  table: string
  path: string
  keys: readonly { column: string; param: string }[]
  createSchema: ZodType
  updateSchema: ZodType
  relations: Readonly<Record<string, string>>
  softDeleteColumn?: string
}

const idKey = [{ column: 'id', param: 'id' }] as const

export const crudResources: Record<string, CrudResourceDefinition> = {
  elections: {
    table: 'elecciones', path: '/elections', keys: idKey,
    createSchema: electionCreateSchema, updateSchema: electionUpdateSchema, relations: {},
  },
  parties: {
    table: 'partidos_politicos', path: '/parties', keys: idKey,
    createSchema: partyCreateSchema, updateSchema: partyUpdateSchema, relations: {}, softDeleteColumn: 'activo',
  },
  people: {
    table: 'candidatos', path: '/people', keys: idKey,
    createSchema: candidateCreateSchema, updateSchema: candidateUpdateSchema, relations: {}, softDeleteColumn: 'activo',
  },
  candidacies: {
    table: 'candidaturas', path: '/candidacies', keys: idKey,
    createSchema: candidacyCreateSchema, updateSchema: candidacyUpdateSchema,
    relations: { eleccion_id: 'elecciones', candidato_id: 'candidatos', partido_id: 'partidos_politicos' },
  },
  plans: {
    table: 'planes_gobierno', path: '/plans', keys: idKey,
    createSchema: governmentPlanCreateSchema, updateSchema: governmentPlanUpdateSchema,
    relations: { eleccion_id: 'elecciones', partido_id: 'partidos_politicos' },
  },
  topics: {
    table: 'temas', path: '/topics', keys: idKey,
    createSchema: topicCreateSchema, updateSchema: topicUpdateSchema,
    relations: { tema_padre_id: 'temas' }, softDeleteColumn: 'activo',
  },
  sources: {
    table: 'fuentes', path: '/sources', keys: idKey,
    createSchema: sourceCreateSchema, updateSchema: sourceUpdateSchema, relations: {},
  },
  proposals: {
    table: 'propuestas', path: '/proposals', keys: idKey,
    createSchema: proposalCreateSchema, updateSchema: proposalUpdateSchema,
    relations: { plan_id: 'planes_gobierno' },
  },
  proposalActions: {
    table: 'propuesta_acciones', path: '/proposal-actions', keys: idKey,
    createSchema: proposalActionCreateSchema, updateSchema: proposalActionUpdateSchema,
    relations: { propuesta_id: 'propuestas' },
  },
  proposalIndicators: {
    table: 'propuesta_indicadores', path: '/proposal-indicators', keys: idKey,
    createSchema: proposalIndicatorCreateSchema, updateSchema: proposalIndicatorUpdateSchema,
    relations: { propuesta_id: 'propuestas' },
  },
  proposalTopics: {
    table: 'propuesta_tema', path: '/proposal-topics',
    keys: [{ column: 'propuesta_id', param: 'proposalId' }, { column: 'tema_id', param: 'topicId' }],
    createSchema: proposalTopicCreateSchema, updateSchema: proposalTopicUpdateSchema,
    relations: { propuesta_id: 'propuestas', tema_id: 'temas' },
  },
  planSources: {
    table: 'plan_fuente', path: '/plan-sources', keys: idKey,
    createSchema: planSourceCreateSchema, updateSchema: planSourceUpdateSchema,
    relations: { plan_id: 'planes_gobierno', fuente_id: 'fuentes' },
  },
  proposalEvidence: {
    table: 'propuesta_evidencia', path: '/proposal-evidence', keys: idKey,
    createSchema: proposalEvidenceCreateSchema, updateSchema: proposalEvidenceUpdateSchema,
    relations: { propuesta_id: 'propuestas', fuente_id: 'fuentes' },
  },
  candidateEvidence: {
    table: 'candidato_evidencia', path: '/candidate-evidence', keys: idKey,
    createSchema: candidateEvidenceCreateSchema, updateSchema: candidateEvidenceUpdateSchema,
    relations: { candidato_id: 'candidatos', fuente_id: 'fuentes' },
  },
  partyEvidence: {
    table: 'partido_evidencia', path: '/party-evidence', keys: idKey,
    createSchema: partyEvidenceCreateSchema, updateSchema: partyEvidenceUpdateSchema,
    relations: { partido_id: 'partidos_politicos', fuente_id: 'fuentes' },
  },
  antecedents: {
    table: 'antecedentes', path: '/antecedents', keys: idKey,
    createSchema: antecedentCreateSchema, updateSchema: antecedentUpdateSchema,
    relations: { candidato_id: 'candidatos' },
  },
  antecedentEvidence: {
    table: 'antecedente_evidencia', path: '/antecedent-evidence', keys: idKey,
    createSchema: antecedentEvidenceCreateSchema, updateSchema: antecedentEvidenceUpdateSchema,
    relations: { antecedente_id: 'antecedentes', fuente_id: 'fuentes' },
  },
  conflicts: {
    table: 'conflictos_documentales', path: '/conflicts', keys: idKey,
    createSchema: documentaryConflictCreateSchema, updateSchema: documentaryConflictUpdateSchema,
    relations: {
      propuesta_id: 'propuestas', antecedente_id: 'antecedentes', candidato_id: 'candidatos',
      partido_id: 'partidos_politicos', plan_id: 'planes_gobierno',
    },
  },
  conflictSources: {
    table: 'conflicto_fuente', path: '/conflict-sources', keys: idKey,
    createSchema: conflictSourceCreateSchema, updateSchema: conflictSourceUpdateSchema,
    relations: { conflicto_id: 'conflictos_documentales', fuente_id: 'fuentes' },
  },
}
