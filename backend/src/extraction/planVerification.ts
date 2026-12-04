import { citationAppearsOnPage, normalizeCitationText } from './pdfText.js'

export type ProposalEvidenceInput = {
  cita_textual: string
  pagina_pdf_inicio: number
  resumen_conciso: string
  meta_texto: string | null
  tiene_meta: boolean
  tiene_plazo: boolean
  tiene_presupuesto: boolean
}

export type ProposalEvidenceResult<T extends ProposalEvidenceInput> = {
  proposal: T
  verified: boolean
  verificacion: 'AUTOMATICA' | null
  reasons: string[]
}

export type CitationPageResolution =
  | { status: 'MATCH'; page: number; matchingPages: number[] }
  | { status: 'CORRECTED'; page: number; matchingPages: number[] }
  | { status: 'NOT_FOUND'; page: null; matchingPages: [] }
  | { status: 'AMBIGUOUS'; page: null; matchingPages: number[] }

export function resolveCitationPage(
  citation: string,
  expectedPage: number,
  pageEvidence: readonly { page: number; text: string }[],
): CitationPageResolution {
  const expectedEvidence = pageEvidence.find(({ page }) => page === expectedPage)
  if (expectedEvidence && citationAppearsOnPage(citation, expectedEvidence.text)) {
    return {
      status: 'MATCH',
      page: expectedPage,
      matchingPages: [expectedPage],
    }
  }

  const matchingPages = pageEvidence
    .filter(({ text }) => citationAppearsOnPage(citation, text))
    .map(({ page }) => page)
  if (matchingPages.length === 1) {
    return { status: 'CORRECTED', page: matchingPages[0]!, matchingPages }
  }
  if (matchingPages.length > 1) {
    return { status: 'AMBIGUOUS', page: null, matchingPages }
  }
  return { status: 'NOT_FOUND', page: null, matchingPages: [] }
}

const numericTokenPattern =
  /(?:\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|(?:s\/\.?|us\$|usd|[$€])\s*(?:cero|\d+(?:[.,]\d+)*)(?:\s*(?:%|por\s+ciento|mil(?:es)?|mill[oó]n(?:es)?|soles?|d[oó]lares?))?|\b(?:cero|\d+(?:[.,]\d+)*)(?:\s*(?:%|por\s+ciento|mil(?:es)?|mill[oó]n(?:es)?|soles?|d[oó]lares?))?)/giu

function numericTokens(value: string) {
  return value.match(numericTokenPattern) ?? []
}

function normalizeNumericEvidence(value: string) {
  return normalizeCitationText(value)
    .replace(/\bcero\b/gu, '0')
    .replace(/\b(\d+),(\d+)\b/gu, (_match, whole: string, fraction: string) => {
      if (fraction.length === 3 && whole.length <= 3 && whole !== '0') {
        return `${whole}${fraction}`
      }
      return `${whole}.${fraction}`
    })
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|por\s+ciento)(?!\p{L})/gu, '$1 por ciento')
}

function wordCount(value: string) {
  return normalizeCitationText(value).split(/\s+/u).filter(Boolean).length
}

export function verifyPlanProposal<T extends ProposalEvidenceInput>(
  proposal: T,
  pageText: string | undefined,
): ProposalEvidenceResult<T> {
  const reasons: string[] = []
  const hasPage = typeof pageText === 'string'

  if (!hasPage || !citationAppearsOnPage(proposal.cita_textual, pageText)) {
    reasons.push('La cita textual no aparece en la página indicada.')
  }
  if (wordCount(proposal.cita_textual) < 8) {
    reasons.push('La cita textual tiene menos de 8 palabras.')
  }

  const summaryTokens = numericTokens(proposal.resumen_conciso)
  const summaryEvidence = normalizeNumericEvidence(
    `${proposal.cita_textual} ${proposal.meta_texto ?? ''}`,
  )
  for (const token of summaryTokens) {
    if (!summaryEvidence.includes(normalizeNumericEvidence(token))) {
      reasons.push(`La cifra o fecha "${token.trim()}" del resumen no aparece en la cita ni en meta_texto.`)
    }
  }

  if (proposal.meta_texto !== null && hasPage) {
    const pageEvidence = normalizeNumericEvidence(pageText)
    for (const token of numericTokens(proposal.meta_texto)) {
      if (!pageEvidence.includes(normalizeNumericEvidence(token))) {
        reasons.push(`La cifra o fecha "${token.trim()}" de meta_texto no aparece en la página.`)
      }
    }
  }

  const citationHasNumericEvidence = numericTokens(proposal.cita_textual).length > 0
  const normalizedProposal = citationHasNumericEvidence
    ? proposal
    : {
      ...proposal,
      tiene_meta: false,
      tiene_plazo: false,
      tiene_presupuesto: false,
    }
  const verified = reasons.length === 0
  return {
    proposal: normalizedProposal,
    verified,
    verificacion: verified ? 'AUTOMATICA' : null,
    reasons,
  }
}
