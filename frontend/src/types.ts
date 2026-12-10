export type TopicDimension = 'SOCIAL' | 'ECONOMICA' | 'INSTITUCIONAL' | 'AMBIENTAL'
export type VerificationMethod = 'AUTOMATICA' | 'HUMANA' | null
export type PartyCargo =
  | 'PRESIDENTE'
  | 'VICEPRESIDENTE_1'
  | 'VICEPRESIDENTE_2'
  | 'SENADOR'
  | 'DIPUTADO'
  | 'PARLAMENTARIO_ANDINO'
export type PresidentialCargo = Extract<PartyCargo, 'PRESIDENTE' | 'VICEPRESIDENTE_1' | 'VICEPRESIDENTE_2'>
export type InscriptionStatus =
  | 'INSCRITA'
  | 'EN_TRAMITE'
  | 'EXCLUIDA'
  | 'RETIRADA'
  | 'NO_VERIFICADA'

export interface Topic {
  id: number
  dimension: TopicDimension
  name: string
}

export interface SourceReference {
  id: number
  title?: string
  name?: string
  issuingOrganization?: string | null
  category?: 'OFICIAL' | 'TERCIARIA' | null
  subtype?: string
  description?: string | null
  publishedAt?: string | null
  url?: string | null
  sourceType?: string
  iconUrl?: string | null
}

export interface CatalogSource extends SourceReference {
  name: string
  category: 'OFICIAL' | 'TERCIARIA'
  subtype: string
  url: string
}

export interface AiSource extends SourceReference {
  title: string
  issuingOrganization: string | null
  publishedAt: string | null
  url: string | null
  sourceType: string
}

export interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface PaginatedResponse<T> {
  data: T[]
  pagination: Pagination
}

export interface PartySummary {
  id: number
  name: string
  acronym: string | null
  presidentLeader: string | null
  shortDescription: string | null
  logoUrl: string | null
}

export interface PartyPlanCoverage {
  parties: PartySummary[]
  loadedPartyIds: number[]
  loadedPlanCount: number
  totalPartyCount: number
}

export interface PartyDetail extends PartySummary {
  foundingDate: string | null
  headquarters: string | null
  affiliateCount: number | null
  history: {
    origin: string | null
    trajectory: string | null
    scenario2026: string | null
  }
  ideology: {
    summary: string | null
    position: string | null
    source: { id: number; name: string; url: string } | null
    labels: Array<{ order: number; label: string }>
  }
  directors: Array<{ id: number; role: string; name: string; order: number }>
  sources: Array<{ title: string; url: string; source: CatalogSource }>
}

export interface PartyCatalogFilters {
  page?: number
  limit?: number
  search?: string
}

export interface PartyPlanFilters {
  dimension?: TopicDimension
  topicId?: number
}

export interface ProposalAction {
  id: number
  order: number
  description: string
}

export interface ProposalIndicator {
  id: number
  name: string
  target: string | null
  targetYear: number | null
}

export interface PlanProposal {
  id: number
  title: string
  summary: string
  citation: string
  section: string | null
  pdfStartPage: number
  metaText: string | null
  hasMeta: boolean
  hasDeadline: boolean
  hasBudget: boolean
  hasResponsible: boolean
  verified: boolean
  verificacion: VerificationMethod
  topics: Array<Topic & { primary: boolean }>
  actions: ProposalAction[]
  indicators: ProposalIndicator[]
}

export interface PartyPlan {
  id: number
  period: string
  pdfUrl: string
  pageCount: number | null
  source: CatalogSource | null
  topicStats: Array<{
    topicId: number
    dimension: TopicDimension
    topic: string
    total: number
    verificadas: number
    no_verificadas: number
  }>
  proposals: PlanProposal[]
}

export interface PartyPlanResponse {
  plan: PartyPlan | null
  plan_cargado: boolean
  plans: PartyPlan[]
}

export interface OrganizationMember {
  candidateId: number
  name: string
  photoUrl: string | null
  cargo: PartyCargo | string
  estadoInscripcion: InscriptionStatus
  listNumber: number
  externalBiographyUrl: string | null
  district: { id: number; name: string }
}

export interface OrganizationFilters {
  cargo?: PartyCargo
  distritoId?: number
}

export interface PartyComparisonProposal {
  id: number
  title: string
  summary: string
  citation: string
  pdfStartPage: number
  metaText: string | null
  hasMeta: boolean
  hasDeadline: boolean
  hasBudget: boolean
  hasResponsible: boolean
  verificacion: VerificationMethod
  verificationNote: string | null
  indicatorCount: number
  plan: { planId: number; period: string; pdfUrl: string }
  source: CatalogSource | null
}

export interface PartyComparisonRelatedProposal extends PartyComparisonProposal {
  temaPrincipal: {
    id: number
    dimension: TopicDimension
    nombre: string
  } | null
}

export interface ComparisonParty {
  party: Pick<PartySummary, 'id' | 'name' | 'acronym'>
  planLoaded: boolean
  total: number
  verificadas: number
  no_verificadas: number
  excludedUnverifiedCount: number
  status: string | null
  proposals: PartyComparisonProposal[]
  relacionadas: PartyComparisonRelatedProposal[]
  concretion: {
    proposalCount: number
    withMeta: number
    withDeadline: number
    withBudget: number
    withIndicators: number
  }
}

export interface ComparisonTopic {
  id: number
  dimension: TopicDimension
  name: string
  parties: ComparisonParty[]
}

export interface ComparisonResult {
  topics: ComparisonTopic[]
}

export interface CandidatePartyCard {
  id: number
  name: string
  siglas: string | null
  logoUrl: string | null
  description?: string | null
}

export interface CandidateSummary {
  id: number
  name: string
  photoUrl: string | null
  cargo: PresidentialCargo
  estadoInscripcion: InscriptionStatus
  party: CandidatePartyCard
}

export interface CandidateCurriculum {
  fechaNacimiento: string | null
  lugarNacimiento: string | null
  gradoAcademicoMaximo: string | null
  educacionTecnica: string | null
  estudiosPosgrado: string | null
  anioDeclaracion: number | null
  ingresosTotales: string | null
  ingresosPublicos: string | null
  ingresosPrivados: string | null
  valorInmuebles: string | null
  cantidadInmuebles: number | null
  valorMuebles: string | null
  cantidadVehiculos: number | null
  accionesEmpresas: string | null
  source: CatalogSource | null
}

export interface CandidateProfile extends CandidateSummary {
  party: CandidatePartyCard & { description: string | null }
  hojaVida: CandidateCurriculum | null
  trayectoria: Array<{
    id: number
    categoria: string
    anioInicio: number | null
    anioFin: number | null
    cargoOPuesto: string
    institucion: string
    nota: string | null
  }>
  declaraciones: {
    sentenciasPenales: string | null
    detalleSentencias: string | null
    obligacionesFamiliares: string | null
    detalleObligaciones: string | null
    anotacionesJee: string | null
    observacionesPatrimonio: string | null
    verificadoEn: string | null
    source: CatalogSource | null
  } | null
  casos: Array<{
    id: number
    titulo: string
    resumen: string
    origen: string
    estado: string
    estadoCaso: string
    fechaPublicacion: string | null
    url: string
    verificadoEn: string | null
    source: CatalogSource
  }>
  videos: Array<{
    id: number
    titulo: string
    youtubeId: string
    fechaPublicacion: string | null
    resumenContexto: string
    source: CatalogSource
  }>
}

export type SourceCatalogItem = CatalogSource

export interface SourceCatalogFilters {
  page?: number
  limit?: number
  search?: string
  category?: 'OFICIAL' | 'TERCIARIA'
}

export type SourceDetail = CatalogSource

export interface AIAnswer {
  answer: string
  evidenceAvailable: boolean
  sources: AiSource[]
  mode: 'ai' | 'evidence-only' | 'documentary'
  timing?: { systemMs: number; providerMs: number }
}
