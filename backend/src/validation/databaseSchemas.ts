import { z } from 'zod'

const queryText = z.string().trim().min(1).max(100).optional()
const positiveQueryId = z.coerce.number().int().positive()
const page = z.coerce.number().int().positive().max(100_000).default(1)
const limit = z.coerce.number().int().positive().max(100).default(20)

export const emptyQuerySchema = z.object({}).strict()

export const candidateQuerySchema = z.object({
  search: queryText,
}).strict()

export const entityIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
}).strict()

export const partyCatalogQuerySchema = z.object({
  search: queryText,
  page,
  limit,
}).strict()

export const sourceCatalogQuerySchema = z.object({
  search: queryText,
  category: z.enum(['OFICIAL', 'TERCIARIA']).optional(),
  page,
  limit,
}).strict()

export const partyPlanQuerySchema = z.object({
  dimension: z.enum(['SOCIAL', 'ECONOMICA', 'INSTITUCIONAL', 'AMBIENTAL']).optional(),
  topicId: positiveQueryId.optional(),
}).strict()

export const organizationQuerySchema = z.object({
  cargo: z.enum([
    'PRESIDENTE',
    'VICEPRESIDENTE_1',
    'VICEPRESIDENTE_2',
    'SENADOR',
    'DIPUTADO',
    'PARLAMENTARIO_ANDINO',
  ]).optional(),
  distritoId: positiveQueryId.optional(),
}).strict()

export const comparisonRequestSchema = z.object({
  partyIds: z.array(z.number().int().positive()).min(2).max(3),
  topicIds: z.array(z.number().int().positive()).min(1).max(20),
}).strict().superRefine(({ partyIds, topicIds }, context) => {
  if (new Set(partyIds).size !== partyIds.length) {
    context.addIssue({ code: 'custom', path: ['partyIds'], message: 'No repitas organizaciones políticas.' })
  }
  if (new Set(topicIds).size !== topicIds.length) {
    context.addIssue({ code: 'custom', path: ['topicIds'], message: 'No repitas temas.' })
  }
})

export const questionSchema = z.object({
  question: z.string().trim().min(3).max(1000),
}).strict()

export const aiComparisonQuestionSchema = z.object({
  candidateIds: z.array(z.number().int().positive()).length(2),
  topicIds: z.array(z.number().int().positive()).min(1).max(20),
  question: z.string().trim().min(3).max(1000),
}).strict().superRefine(({ candidateIds, topicIds }, context) => {
  if (new Set(candidateIds).size !== candidateIds.length) {
    context.addIssue({ code: 'custom', path: ['candidateIds'], message: 'Selecciona candidaturas diferentes.' })
  }
  if (new Set(topicIds).size !== topicIds.length) {
    context.addIssue({ code: 'custom', path: ['topicIds'], message: 'No repitas temas.' })
  }
})

export type CandidateQuery = z.infer<typeof candidateQuerySchema>
export type PartyCatalogQuery = z.infer<typeof partyCatalogQuerySchema>
export type SourceCatalogQuery = z.infer<typeof sourceCatalogQuerySchema>
export type PartyPlanQuery = z.infer<typeof partyPlanQuerySchema>
export type OrganizationQuery = z.infer<typeof organizationQuerySchema>
