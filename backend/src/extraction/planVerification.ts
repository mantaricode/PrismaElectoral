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
  /(?:\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|(?:s\/\.?|us\$|usd|[$€])\s*\d+(?:[.,]\d+)*(?:\s*(?:%|por\s+ciento|mil(?:es)?|mill[oó]n(?:es)?|soles?|d[oó]lares?))?|\d+(?:[.,]\d+)*(?:\s*(?:%|por\s+ciento|mil(?:es)?|mill[oó]n(?:es)?|soles?|d[oó]lares?))?)/giu

function numericTokens(value: string) {
  return value.match(numericTokenPattern) ?? []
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
  const summaryEvidence = normalizeCitationText(
    `${proposal.cita_textual} ${proposal.meta_texto ?? ''}`,
  )
  for (const token of summaryTokens) {
    if (!summaryEvidence.includes(normalizeCitationText(token))) {
      reasons.push(`La cifra o fecha "${token.trim()}" del resumen no aparece en la cita ni en meta_texto.`)
    }
  }

  if (proposal.meta_texto !== null && hasPage) {
    const pageEvidence = normalizeCitationText(pageText)
    for (const token of numericTokens(proposal.meta_texto)) {
      if (!pageEvidence.includes(normalizeCitationText(token))) {
        reasons.push(`La cifra o fecha "${token.trim()}" de meta_texto no aparece en la página.`)
      }
    }
  }

  const citationHasNumericEvidence = numericTokens(proposal.cita_textual).length > 0
  const hasUnsupportedTrueFlag = !citationHasNumericEvidence &&
    (proposal.tiene_meta || proposal.tiene_plazo || proposal.tiene_presupuesto)
  if (hasUnsupportedTrueFlag) {
    reasons.push('Las marcas de meta, plazo o presupuesto requieren evidencia numérica en la cita.')
  }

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
