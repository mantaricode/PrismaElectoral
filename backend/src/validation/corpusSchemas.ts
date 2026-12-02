import { z } from 'zod'

const externalId = z.string()
  .min(1)
  .max(255)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/, 'Usa un identificador externo estable sin espacios.')
const requiredText = (max: number) => z.string().min(1).max(max)
const optionalText = (max: number) => z.string().max(max).nullable().optional()
const nullableText = (max: number) => z.string().max(max).nullable().optional()
const unsignedInt = z.number().int().min(0).max(4_294_967_295)
const pdfPage = z.number().int().min(1).max(4_294_967_295)
const unsignedSmallInt = z.number().int().min(0).max(65_535)
const positiveInt = z.number().int().min(1).max(4_294_967_295)
const boolean = z.boolean()
const date = z.string().date()
const sha256 = z.string().regex(/^[a-fA-F0-9]{64}$/)
const evidenceRole = z.enum(['PRINCIPAL', 'COMPLEMENTARIA', 'CONTRADICTORIA'])
const planVerificationStatus = z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADO', 'OBSERVADO'])
const proposalVerificationStatus = z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA'])
const evidenceVerificationStatus = z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA'])
const antecedentVerificationStatus = planVerificationStatus
const relativeDocumentPath = z.string().min(1).max(1000).refine((value) => {
  const parts = value.split('/')
  return value.startsWith('documents/') &&
    !value.includes('\\') &&
    parts.every((part) => part.length > 0 && part !== '.' && part !== '..')
}, 'La ruta debe ser relativa a documents/ y no puede salir de esa carpeta.')
const dateTime = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/)
  .refine((value) => {
    if (!date.safeParse(value.slice(0, 10)).success) return false
    const time = value.slice(11).split(':').map((part) => Number(part.split('.')[0]))
    return time[0]! <= 23 && time[1]! <= 59 && time[2]! <= 59
  }, 'La fecha y hora no son válidas.')

function withExternalId<T extends z.ZodRawShape>(shape: T) {
  return z.object({ externalId, ...shape }).strict()
}

function validatePageRange(
  value: { pdfPageStart?: number | null; pdfPageEnd?: number | null },
  context: z.RefinementCtx,
) {
  if (value.pdfPageStart != null && value.pdfPageEnd != null && value.pdfPageEnd < value.pdfPageStart) {
    context.addIssue({
      code: 'custom',
      path: ['pdfPageEnd'],
      message: 'Debe ser mayor o igual que pdfPageStart.',
    })
  }
}

const electionSchema = withExternalId({
  name: requiredText(200),
  type: z.enum(['GENERAL', 'REGIONAL', 'MUNICIPAL', 'CONGRESAL', 'PARLAMENTO_ANDINO', 'OTRA']).optional(),
  country: z.string().max(100).optional(),
  votingDate: date.nullable().optional(),
  governmentPeriod: optionalText(40),
  status: z.enum(['PLANIFICADA', 'EN_CURSO', 'FINALIZADA', 'CANCELADA']).optional(),
  description: optionalText(65_535),
})

const partySchema = withExternalId({
  name: requiredText(200),
  acronym: z.string().max(30).nullable().optional(),
  description: optionalText(65_535),
  website: z.string().url().max(2048).nullable().optional(),
  logoUrl: z.string().url().max(2048).nullable().optional(),
  registrationStatus: z.enum(['INSCRITO', 'EN_PROCESO', 'CANCELADO', 'NO_VERIFICADO', 'OTRO']).optional(),
  active: boolean.optional(),
})

const candidateSchema = withExternalId({
  fullName: requiredText(220),
  biography: optionalText(65_535),
  photoUrl: z.string().url().max(2048).nullable().optional(),
  birthDate: date.nullable().optional(),
  active: boolean.optional(),
})

const candidacySchema = withExternalId({
  electionId: externalId,
  candidateId: externalId,
  partyId: externalId,
  office: requiredText(120),
  registrationStatus: z.enum(['INSCRITA', 'EN_TRAMITE', 'EXCLUIDA', 'RETIRADA', 'NO_VERIFICADA', 'OTRO']).optional(),
  listNumber: z.string().max(30).nullable().optional(),
  notes: optionalText(65_535),
})

const governmentPlanSchema = withExternalId({
  electionId: externalId,
  partyId: externalId,
  title: requiredText(300),
  description: optionalText(65_535),
  period: optionalText(40),
  documentVersion: z.string().max(40).optional(),
  verificationStatus: planVerificationStatus.optional(),
})

const topicSchema = withExternalId({
  parentTopicId: externalId.nullable().optional(),
  name: requiredText(150),
  slug: requiredText(170),
  description: optionalText(65_535),
  active: boolean.optional(),
})

const sourceSchema = withExternalId({
  nature: z.enum(['OFICIAL', 'TERCERO']),
  documentType: z.enum([
    'PLAN_GOBIERNO', 'HOJA_VIDA', 'RESOLUCION', 'DISPOSICION_FISCAL', 'SENTENCIA',
    'NORMA', 'NOTICIA', 'INFORME', 'DECLARACION', 'OTRO',
  ]).optional(),
  title: requiredText(500),
  issuer: z.string().max(220).nullable().optional(),
  publishedAt: date.nullable().optional(),
  consultedAt: date.nullable().optional(),
  url: z.string().url().max(2048).nullable().optional(),
  fileName: z.string().max(255).nullable().optional(),
  documentPath: relativeDocumentPath.nullable().optional(),
  mimeType: z.string().max(120).nullable().optional(),
  pageCount: unsignedInt.nullable().optional(),
  sha256: sha256.nullable().optional(),
  verificationStatus: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA', 'NO_DISPONIBLE']).optional(),
  notes: optionalText(65_535),
})

const proposalSchema = withExternalId({
  planId: externalId,
  code: requiredText(60),
  title: requiredText(300),
  summary: requiredText(65_535),
  objective: optionalText(65_535),
  targetPopulation: optionalText(65_535),
  territorialScope: optionalText(65_535),
  generalTimeline: z.string().max(150).nullable().optional(),
  documentOrder: unsignedInt.nullable().optional(),
  verificationStatus: proposalVerificationStatus.optional(),
})

const proposalActionSchema = withExternalId({
  proposalId: externalId,
  description: requiredText(65_535),
  order: unsignedSmallInt.optional(),
})

const proposalIndicatorSchema = withExternalId({
  proposalId: externalId,
  name: requiredText(250),
  description: optionalText(65_535),
  baselineValue: z.number().finite().min(-99_999_999_999_999.9999).max(99_999_999_999_999.9999).nullable().optional(),
  targetValue: z.number().finite().min(-99_999_999_999_999.9999).max(99_999_999_999_999.9999).nullable().optional(),
  unit: z.string().max(80).nullable().optional(),
  baselineYear: unsignedSmallInt.nullable().optional(),
  targetYear: unsignedSmallInt.nullable().optional(),
  textualGoal: optionalText(65_535),
})

const proposalTopicSchema = withExternalId({
  proposalId: externalId,
  topicId: externalId,
  isPrimary: boolean.optional(),
})

const planSourceSchema = withExternalId({
  planId: externalId,
  sourceId: externalId,
  documentRole: z.enum(['DOCUMENTO_ORIGINAL', 'COPIA', 'REFERENCIA_COMPLEMENTARIA', 'OTRO']).optional(),
  isPrimary: boolean.optional(),
  notes: optionalText(65_535),
})

const proposalEvidenceSchema = withExternalId({
  proposalId: externalId,
  sourceId: externalId,
  pdfPageStart: pdfPage.nullable().optional(),
  pdfPageEnd: pdfPage.nullable().optional(),
  printedPageStart: z.string().max(30).nullable().optional(),
  printedPageEnd: z.string().max(30).nullable().optional(),
  literalExcerpt: requiredText(65_535),
  evidenceRole: evidenceRole.optional(),
  verificationStatus: evidenceVerificationStatus.optional(),
  notes: optionalText(65_535),
}).superRefine(validatePageRange)

const candidateEvidenceSchema = withExternalId({
  candidateId: externalId,
  sourceId: externalId,
  supportedData: requiredText(220),
  literalExcerpt: requiredText(65_535),
  pdfPageStart: pdfPage.nullable().optional(),
  pdfPageEnd: pdfPage.nullable().optional(),
  printedPageStart: z.string().max(30).nullable().optional(),
  printedPageEnd: z.string().max(30).nullable().optional(),
  verificationStatus: evidenceVerificationStatus.optional(),
  isPrimary: boolean.optional(),
  notes: optionalText(65_535),
}).superRefine(validatePageRange)

const partyEvidenceSchema = withExternalId({
  partyId: externalId,
  sourceId: externalId,
  supportedData: requiredText(220),
  literalExcerpt: requiredText(65_535),
  pdfPageStart: pdfPage.nullable().optional(),
  pdfPageEnd: pdfPage.nullable().optional(),
  printedPageStart: z.string().max(30).nullable().optional(),
  printedPageEnd: z.string().max(30).nullable().optional(),
  verificationStatus: evidenceVerificationStatus.optional(),
  isPrimary: boolean.optional(),
  notes: optionalText(65_535),
}).superRefine(validatePageRange)

const antecedentSchema = withExternalId({
  candidateId: externalId,
  title: requiredText(300),
  description: requiredText(65_535),
  type: z.enum([
    'DENUNCIA', 'INVESTIGACION', 'PROCESO_FISCAL', 'PROCESO_JUDICIAL',
    'SENTENCIA', 'SANCION_ADMINISTRATIVA', 'OTRO',
  ]).optional(),
  legalStatus: z.string().max(220).nullable().optional(),
  caseIdentifier: z.string().max(150).nullable().optional(),
  eventDate: date.nullable().optional(),
  registeredDate: date.nullable().optional(),
  statusAsOfDate: date.nullable().optional(),
  verificationStatus: antecedentVerificationStatus.optional(),
})

const antecedentEvidenceSchema = withExternalId({
  antecedentId: externalId,
  sourceId: externalId,
  pdfPageStart: unsignedInt.nullable().optional(),
  pdfPageEnd: unsignedInt.nullable().optional(),
  printedPageStart: z.string().max(30).nullable().optional(),
  printedPageEnd: z.string().max(30).nullable().optional(),
  literalExcerpt: requiredText(65_535),
  evidenceRole: evidenceRole.optional(),
  verificationStatus: evidenceVerificationStatus.optional(),
  notes: optionalText(65_535),
}).superRefine(validatePageRange)

const documentaryConflictSchema = withExternalId({
  proposalId: externalId.optional(),
  antecedentId: externalId.optional(),
  candidateId: externalId.optional(),
  partyId: externalId.optional(),
  planId: externalId.optional(),
  type: z.enum(['CONTENIDO', 'FECHA', 'ESTADO_JURIDICO', 'IDENTIDAD', 'CIFRA', 'OTRO']).optional(),
  description: requiredText(65_535),
  status: z.enum(['PENDIENTE', 'EN_REVISION', 'RESUELTO', 'NO_RESOLUBLE']).optional(),
  resolutionCriteria: optionalText(65_535),
  resolvedAt: dateTime.nullable().optional(),
}).superRefine((conflict, context) => {
  const targets = ['proposalId', 'antecedentId', 'candidateId', 'partyId', 'planId']
    .filter((key) => conflict[key as keyof typeof conflict] !== undefined)
  if (targets.length !== 1) {
    context.addIssue({
      code: 'custom',
      path: [],
      message: 'El conflicto debe referenciar exactamente una entidad afectada.',
    })
  }
})

const conflictSourceSchema = withExternalId({
  conflictId: externalId,
  sourceId: externalId,
  pdfPage: pdfPage.nullable().optional(),
  literalExcerpt: optionalText(65_535),
  role: z.enum(['RESPALDA_VERSION_A', 'RESPALDA_VERSION_B', 'CONTEXTUAL', 'OTRO']).optional(),
  notes: optionalText(65_535),
})

export const corpusCollectionSchemas = {
  elections: z.array(electionSchema),
  parties: z.array(partySchema),
  candidates: z.array(candidateSchema),
  candidacies: z.array(candidacySchema),
  government_plans: z.array(governmentPlanSchema),
  topics: z.array(topicSchema),
  sources: z.array(sourceSchema),
  proposals: z.array(proposalSchema),
  proposal_actions: z.array(proposalActionSchema),
  proposal_indicators: z.array(proposalIndicatorSchema),
  proposal_topics: z.array(proposalTopicSchema),
  plan_sources: z.array(planSourceSchema),
  proposal_evidence: z.array(proposalEvidenceSchema),
  candidate_evidence: z.array(candidateEvidenceSchema),
  party_evidence: z.array(partyEvidenceSchema),
  antecedents: z.array(antecedentSchema),
  antecedent_evidence: z.array(antecedentEvidenceSchema),
  documentary_conflicts: z.array(documentaryConflictSchema),
  conflict_sources: z.array(conflictSourceSchema),
} satisfies Record<string, z.ZodType>

export const corpusRecordSchemas = {
  elections: electionSchema,
  parties: partySchema,
  candidates: candidateSchema,
  candidacies: candidacySchema,
  government_plans: governmentPlanSchema,
  topics: topicSchema,
  sources: sourceSchema,
  proposals: proposalSchema,
  proposal_actions: proposalActionSchema,
  proposal_indicators: proposalIndicatorSchema,
  proposal_topics: proposalTopicSchema,
  plan_sources: planSourceSchema,
  proposal_evidence: proposalEvidenceSchema,
  candidate_evidence: candidateEvidenceSchema,
  party_evidence: partyEvidenceSchema,
  antecedents: antecedentSchema,
  antecedent_evidence: antecedentEvidenceSchema,
  documentary_conflicts: documentaryConflictSchema,
  conflict_sources: conflictSourceSchema,
} satisfies Record<CorpusCollectionName, z.ZodType>

export const corpusManifestSchema = z.object({
  formatVersion: z.literal(1),
  targetSchema: z.literal('prisma_electoral_bd'),
  identifierField: z.literal('externalId'),
  identifierPolicy: z.literal('immutable-case-sensitive'),
  documentsDirectory: z.literal('documents'),
  collections: z.object({
    elections: z.literal('elections.json'),
    parties: z.literal('parties.json'),
    candidates: z.literal('candidates.json'),
    candidacies: z.literal('candidacies.json'),
    governmentPlans: z.literal('government_plans.json'),
    topics: z.literal('topics.json'),
    sources: z.literal('sources.json'),
    proposals: z.literal('proposals.json'),
    proposalActions: z.literal('proposal_actions.json'),
    proposalIndicators: z.literal('proposal_indicators.json'),
    proposalTopics: z.literal('proposal_topics.json'),
    planSources: z.literal('plan_sources.json'),
    proposalEvidence: z.literal('proposal_evidence.json'),
    candidateEvidence: z.literal('candidate_evidence.json'),
    partyEvidence: z.literal('party_evidence.json'),
    antecedents: z.literal('antecedents.json'),
    antecedentEvidence: z.literal('antecedent_evidence.json'),
    documentaryConflicts: z.literal('documentary_conflicts.json'),
    conflictSources: z.literal('conflict_sources.json'),
  }).strict(),
}).strict()

export type CorpusCollectionName = keyof typeof corpusCollectionSchemas
