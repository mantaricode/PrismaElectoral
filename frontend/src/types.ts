export interface Election {
  id: number
  name: string
}

export interface PoliticalParty {
  id: number
  name: string
  acronym?: string | null
  description: string | null
  website?: string | null
  logoUrl?: string | null
  registrationStatus?: PartyRegistrationStatus
  active?: boolean
  sources?: Source[]
}

export type PartyRegistrationStatus = 'INSCRITO' | 'EN_PROCESO' | 'CANCELADO' | 'NO_VERIFICADO' | 'OTRO'
export type SourceNature = 'OFICIAL' | 'TERCERO'
export type SourceDocumentType =
  | 'PLAN_GOBIERNO' | 'HOJA_VIDA' | 'RESOLUCION' | 'DISPOSICION_FISCAL' | 'SENTENCIA'
  | 'NORMA' | 'NOTICIA' | 'INFORME' | 'DECLARACION' | 'OTRO'
export type SourceVerificationStatus = 'PENDIENTE' | 'EN_REVISION' | 'VERIFICADA' | 'OBSERVADA' | 'NO_DISPONIBLE'

export const partyRegistrationStatuses: readonly PartyRegistrationStatus[] = [
  'INSCRITO', 'EN_PROCESO', 'CANCELADO', 'NO_VERIFICADO', 'OTRO',
]
export const sourceNatures: readonly SourceNature[] = ['OFICIAL', 'TERCERO']
export const sourceDocumentTypes: readonly SourceDocumentType[] = [
  'PLAN_GOBIERNO', 'HOJA_VIDA', 'RESOLUCION', 'DISPOSICION_FISCAL', 'SENTENCIA',
  'NORMA', 'NOTICIA', 'INFORME', 'DECLARACION', 'OTRO',
]
export const sourceVerificationStatuses: readonly SourceVerificationStatus[] = [
  'PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA', 'NO_DISPONIBLE',
]

export interface PartyCatalogItem extends PoliticalParty {
  acronym: string | null
  registrationStatus: PartyRegistrationStatus
  active: boolean
}

export interface Candidate {
  id: number
  fullName: string
  biography: string | null
  photoUrl: string | null
}

export interface Candidacy {
  id: number
  personId: number
  fullName: string
  biography: string | null
  photoUrl: string | null
  cargoPostulado: string
  estadoInscripcion: string
  election: Election
  party: PoliticalParty
}

export interface Source {
  id: number
  title: string
  issuingOrganization: string | null
  publishedAt: string | null
  url: string | null
  sourceType: string
}

export interface SourceCatalogItem extends Source {
  nature: SourceNature
  verificationStatus: SourceVerificationStatus
}

export interface SourceDetail extends Source {
  nature: SourceNature
  verificationStatus: SourceVerificationStatus
  pageCount: number | null
  observations: string | null
}

export interface CatalogPagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface PaginatedResponse<T> {
  data: T[]
  pagination: CatalogPagination
}

export interface AdminSessionResponse {
  authenticated: true
  csrfToken: string
  expiresAt: number
}

export interface PartyCatalogFilters {
  page?: number
  limit?: number
  search?: string
  estado_registro?: PartyRegistrationStatus
  activo?: boolean
  sortBy?: 'id' | 'nombre' | 'siglas' | 'estado_registro'
  sortOrder?: 'asc' | 'desc'
}

export interface SourceCatalogFilters {
  page?: number
  limit?: number
  search?: string
  naturaleza?: SourceNature
  tipo_documento?: SourceDocumentType
  entidad_emisora?: string
  estado_verificacion?: SourceVerificationStatus
  sortBy?: 'id' | 'titulo' | 'entidad_emisora' | 'fecha_publicacion' | 'naturaleza' | 'tipo_documento' | 'estado_verificacion'
  sortOrder?: 'asc' | 'desc'
}

export interface Topic {
  id: number
  name: string
  isPrimary?: boolean
}

export interface ProposalAction {
  id: number
  description: string
  order: number
}

export interface ProposalIndicator {
  id: number
  name: string
  description: string | null
  baselineValue: string | number | null
  targetValue: string | number | null
  unit: string | null
  baselineYear: number | null
  targetYear: number | null
  textualTarget: string | null
}

export interface ProposalEvidence {
  id: number
  excerpt: string
  role: string
  pdfStartPage: number | null
  pdfEndPage: number | null
  printedStartPage?: string | null
  printedEndPage?: string | null
  source: Source
}

export interface Proposal {
  id: number
  candidacyId: number
  candidateName: string
  partyName: string
  electionName: string
  cargoPostulado: string
  code: string
  title: string
  description: string
  objective: string | null
  topics: Topic[]
  sources: Source[]
  evidence: ProposalEvidence[]
  actions: ProposalAction[]
  indicators: ProposalIndicator[]
}

export interface GovernmentPlan {
  id: number
  title: string
  description: string | null
  period: string | null
  version: string
  sources: (Source & {
    documentRole: string
    isPrimary: boolean
    observations: string | null
  })[]
}

export interface AntecedentEvidence {
  id: number
  excerpt: string
  role: string
  pdfStartPage: number | null
  pdfEndPage: number | null
  printedStartPage: string | null
  printedEndPage: string | null
  source: Source
}

export interface Antecedent {
  id: number
  title: string
  description: string
  eventDate: string | null
  recordDate: string | null
  statusCutoffDate: string | null
  recordType: string
  legalStatus: string | null
  sources: Source[]
  evidence: AntecedentEvidence[]
}

export interface ConflictSource {
  id: number
  page: number | null
  excerpt: string | null
  role: string
  observations: string | null
  source: Source
}

export interface DocumentaryConflict {
  id: number
  proposalId: number | null
  antecedentId: number | null
  candidateId: number | null
  partyId: number | null
  planId: number | null
  type: string
  description: string
  state: string
  resolutionCriteria: string | null
  resolvedAt: string | null
  sources: ConflictSource[]
}

export interface CandidacyProfile extends Candidacy {
  sources: Source[]
  plans: GovernmentPlan[]
  proposals: Proposal[]
  antecedents: Antecedent[]
  conflicts: DocumentaryConflict[]
}

export interface ApiError {
  error: { code: string; message: string }
}

export interface AIAnswer {
  answer: string
  evidenceAvailable: boolean
  sources: Source[]
  mode: 'ai' | 'evidence-only' | 'documentary'
  timing?: { systemMs: number; providerMs: number }
  comparison?: {
    topics: ComparisonTopicResult[]
    analysis?: string | null
    analysisError?: string | null
  }
}

export interface ComparisonProposalSummary {
  title: string
  summary: string
  objective: string | null
  targetPopulation: string | null
  territorialScope: string | null
  generalTimeline: string | null
  actions: string[]
  indicators: string[]
  sourceIds: number[]
  evidence: ProposalEvidence[]
}

export interface ComparisonCandidateResult {
  candidacyId: number
  name: string
  partyName: string
  proposals: ComparisonProposalSummary[]
}

export interface ComparisonTopicResult {
  id: number
  name: string
  candidates: ComparisonCandidateResult[]
}
