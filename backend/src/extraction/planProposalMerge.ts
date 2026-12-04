import { normalizeCitationText } from './pdfText.js'

export type MergeablePlanProposal = {
  cita_textual: string
  pagina_pdf_inicio: number
}

export function mergePlanProposals<T extends MergeablePlanProposal>(
  regenerated: readonly T[],
  existing: readonly T[],
) {
  const seen = new Set<string>()
  const merged: T[] = []

  for (const proposal of [...regenerated, ...existing]) {
    const key = `${proposal.pagina_pdf_inicio}\0${normalizeCitationText(proposal.cita_textual)}`
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(proposal)
  }

  return {
    proposals: merged,
    duplicatesRemoved: regenerated.length + existing.length - merged.length,
  }
}
