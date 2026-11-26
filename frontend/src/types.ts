export interface Source {
  id: number
  title: string
  issuingOrganization: string | null
  publishedAt: string | null
  url: string | null
  sourceType: string
}

export interface Topic {
  id: number
  name: string
  isPrimary?: boolean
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
  evidence: {
    id: number
    excerpt: string
    role: string
    pdfStartPage: number | null
    pdfEndPage: number | null
    source: Source
  }[]
  actions: { id: number; description: string; order: number }[]
  indicators: {
    id: number
    name: string
    description: string | null
    baselineValue: string | number | null
    targetValue: string | number | null
    unit: string | null
    baselineYear: number | null
    targetYear: number | null
    textualTarget: string | null
  }[]
}

export interface Candidate {
  id: number
  personId: number
  fullName: string
  biography: string | null
  photoUrl: string | null
  cargoPostulado: string
  estadoInscripcion: string
  election: { id: number; name: string }
  sources?: Source[]
  party: { id: number; name: string; description: string | null; sources?: Source[] }
}

export interface CandidateProfile extends Candidate {
  plans: {
    id: number; title: string; description: string | null; period: string | null; version: string
    sources: (Source & { documentRole: string; isPrimary: boolean; observations: string | null })[]
  }[]
  proposals: Proposal[]
  antecedents: {
    id: number
    title: string
    description: string
    eventDate: string | null
    recordDate: string | null
    statusCutoffDate: string | null
    recordType: string
    legalStatus: string | null
    sources: Source[]
    evidence: {
      id: number
      excerpt: string
      role: string
      pdfStartPage: number | null
      pdfEndPage: number | null
      printedStartPage: string | null
      printedEndPage: string | null
      source: Source
    }[]
  }[]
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
}
