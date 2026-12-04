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

export const CITATION_RECONSTRUCTION_THRESHOLD = 0.95

type NormalizedText = {
  characters: string[]
  sourceStarts: number[]
  sourceEnds: number[]
}

function normalizeWithSourceOffsets(value: string): NormalizedText {
  const characters: string[] = []
  const sourceStarts: number[] = []
  const sourceEnds: number[] = []
  let pendingSpace: { start: number; end: number } | null = null

  for (let index = 0; index < value.length;) {
    if (value[index] === '-') {
      const continuation = /^-\s*\r?\n\s*/u.exec(value.slice(index))
      if (continuation) {
        index += continuation[0].length
        continue
      }
    }

    const codePoint = value.codePointAt(index)
    if (codePoint === undefined) break
    const character = String.fromCodePoint(codePoint)
    const sourceEnd = index + character.length
    if (/\s/u.test(character)) {
      if (characters.length > 0) {
        pendingSpace = pendingSpace
          ? { start: pendingSpace.start, end: sourceEnd }
          : { start: index, end: sourceEnd }
      }
      index = sourceEnd
      continue
    }

    if (pendingSpace) {
      characters.push(' ')
      sourceStarts.push(pendingSpace.start)
      sourceEnds.push(pendingSpace.end)
      pendingSpace = null
    }

    const normalized = Array.from(
      character.normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLocaleLowerCase('es'),
    )
    for (const normalizedCharacter of normalized) {
      characters.push(normalizedCharacter)
      sourceStarts.push(index)
      sourceEnds.push(sourceEnd)
    }
    index = sourceEnd
  }

  return { characters, sourceStarts, sourceEnds }
}

function longestCommonSubsequenceLength(left: readonly string[], right: readonly string[]) {
  let previous = new Uint32Array(right.length + 1)
  for (const leftCharacter of left) {
    const current = new Uint32Array(right.length + 1)
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      current[rightIndex] = leftCharacter === right[rightIndex - 1]
        ? previous[rightIndex - 1]! + 1
        : Math.max(previous[rightIndex]!, current[rightIndex - 1]!)
    }
    previous = current
  }
  return previous[right.length]!
}

function citationWindowCandidates(
  citation: readonly string[],
  pageText: readonly string[],
) {
  const gramLength = Math.min(8, citation.length)
  const pageGrams = new Map<string, number[]>()
  for (let index = 0; index <= pageText.length - gramLength; index += 1) {
    const gram = pageText.slice(index, index + gramLength).join('')
    const positions = pageGrams.get(gram) ?? []
    positions.push(index)
    pageGrams.set(gram, positions)
  }

  const shifts = new Map<number, number>()
  const sampleStep = Math.max(1, Math.floor(citation.length / 30))
  for (let citationIndex = 0;
    citationIndex <= citation.length - gramLength;
    citationIndex += sampleStep) {
    const gram = citation.slice(citationIndex, citationIndex + gramLength).join('')
    for (const pageIndex of pageGrams.get(gram) ?? []) {
      const shift = pageIndex - citationIndex
      shifts.set(shift, (shifts.get(shift) ?? 0) + 1)
    }
  }

  const starts = [...shifts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 20)
    .flatMap(([shift]) => [shift - 1, shift, shift + 1])
  const maximumDelta = Math.max(2, Math.ceil(citation.length * 0.05))
  const widthOffsets = new Set([
    -maximumDelta,
    -Math.ceil(maximumDelta * 0.75),
    -Math.ceil(maximumDelta * 0.5),
    -Math.ceil(maximumDelta * 0.25),
    0,
    Math.ceil(maximumDelta * 0.25),
    Math.ceil(maximumDelta * 0.5),
    Math.ceil(maximumDelta * 0.75),
    maximumDelta,
  ])
  const widths = [...widthOffsets]
    .map((offset) => citation.length + offset)
    .filter((width) => width > 0)

  return [...new Set(starts)].flatMap((start) =>
    widths
      .filter((width) => start >= 0 && start + width <= pageText.length)
      .map((width) => ({ start, width })))
}

export function findClosestCitationWindow(citation: string, pageText: string) {
  const normalizedCitation = normalizeWithSourceOffsets(citation).characters
  const normalizedPage = normalizeWithSourceOffsets(pageText)
  if (normalizedCitation.length === 0 || normalizedPage.characters.length === 0) return null

  let best: { citation: string; similarity: number } | null = null
  for (const { start, width } of citationWindowCandidates(
    normalizedCitation,
    normalizedPage.characters,
  )) {
    const window = normalizedPage.characters.slice(start, start + width)
    const matches = longestCommonSubsequenceLength(normalizedCitation, window)
    const similarity = 2 * matches / (normalizedCitation.length + window.length)
    if (best && similarity <= best.similarity) continue

    const sourceStart = normalizedPage.sourceStarts[start]
    const sourceEnd = normalizedPage.sourceEnds[start + width - 1]
    if (sourceStart === undefined || sourceEnd === undefined) continue
    best = {
      citation: pageText.slice(sourceStart, sourceEnd),
      similarity,
    }
  }
  return best
}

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
