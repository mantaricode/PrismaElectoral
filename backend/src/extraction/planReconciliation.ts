import { normalizeCitationText } from './pdfText.js'

export type ReconciliationCandidate<T extends {
  cita_textual: string
  pagina_pdf_inicio: number
  titulo_corto: string
}> = {
  proposal: T
  verified: boolean
  origin: 'CORPUS' | 'v1' | 'v2' | 'v3' | 'v2+v3'
}

function normalizedTitle(value: string) {
  return normalizeCitationText(value)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function similarity(left: string, right: string) {
  const leftCharacters = Array.from(left)
  const rightCharacters = Array.from(right)
  if (leftCharacters.length + rightCharacters.length === 0) return 1
  const previous = new Uint32Array(rightCharacters.length + 1)
  let priorRow = previous
  for (const leftCharacter of leftCharacters) {
    const current = new Uint32Array(rightCharacters.length + 1)
    for (let index = 1; index <= rightCharacters.length; index += 1) {
      current[index] = leftCharacter === rightCharacters[index - 1]
        ? priorRow[index - 1]! + 1
        : Math.max(priorRow[index]!, current[index - 1]!)
    }
    priorRow = current
  }
  const common = priorRow[rightCharacters.length]!
  return 2 * common / (leftCharacters.length + rightCharacters.length)
}

export function areDuplicatePlanProposals(
  left: ReconciliationCandidate<{ cita_textual: string; pagina_pdf_inicio: number; titulo_corto: string }>['proposal'],
  right: ReconciliationCandidate<{ cita_textual: string; pagina_pdf_inicio: number; titulo_corto: string }>['proposal'],
) {
  if (normalizedTitle(left.titulo_corto) === normalizedTitle(right.titulo_corto)) return true
  if (left.pagina_pdf_inicio !== right.pagina_pdf_inicio) return false

  const leftCitation = normalizeCitationText(left.cita_textual)
  const rightCitation = normalizeCitationText(right.cita_textual)
  return leftCitation === rightCitation ||
    similarity(normalizedTitle(left.titulo_corto), normalizedTitle(right.titulo_corto)) >= 0.8 ||
    similarity(leftCitation, rightCitation) >= 0.9
}

const originPriority: Record<ReconciliationCandidate<never>['origin'], number> = {
  CORPUS: 0,
  v1: 1,
  v2: 2,
  v3: 3,
  'v2+v3': 4,
}

function compareCandidates<T extends {
  cita_textual: string
  pagina_pdf_inicio: number
  titulo_corto: string
}>(
  left: ReconciliationCandidate<T>,
  right: ReconciliationCandidate<T>,
) {
  if (left.verified !== right.verified) return left.verified ? -1 : 1
  if (left.proposal.cita_textual.length !== right.proposal.cita_textual.length) {
    return right.proposal.cita_textual.length - left.proposal.cita_textual.length
  }
  return originPriority[right.origin] - originPriority[left.origin]
}

export function deduplicatePlanProposals<T extends {
  cita_textual: string
  pagina_pdf_inicio: number
  titulo_corto: string
}>(
  candidates: readonly ReconciliationCandidate<T>[],
) {
  const orderedCandidates = candidates
    .map((candidate, index) => ({ candidate, index }))
    .sort((left, right) =>
      compareCandidates(left.candidate, right.candidate) || left.index - right.index)
  const groups: Array<{
    selected: ReconciliationCandidate<T>
    duplicates: ReconciliationCandidate<T>[]
  }> = []
  for (const { candidate } of orderedCandidates) {
    const group = groups.find(({ selected }) =>
      areDuplicatePlanProposals(selected.proposal, candidate.proposal))
    if (group) group.duplicates.push(candidate)
    else groups.push({ selected: candidate, duplicates: [] })
  }

  const winners = groups.map(({ selected }) => selected.proposal)
  const selectedCandidates = groups.map(({ selected }) => selected)
  const duplicates: Array<{
    discarded: T
    selected: T
    discardedOrigin: ReconciliationCandidate<T>['origin']
    selectedOrigin: ReconciliationCandidate<T>['origin']
  }> = []
  for (const group of groups) {
    for (const duplicate of group.duplicates) {
      duplicates.push({
        discarded: duplicate.proposal,
        selected: group.selected.proposal,
        discardedOrigin: duplicate.origin,
        selectedOrigin: group.selected.origin,
      })
    }
  }

  return { winners, selectedCandidates, duplicates }
}
