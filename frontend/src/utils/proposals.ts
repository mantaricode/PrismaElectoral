export const PROPOSALS_PAGE_SIZE = 10

export function sortProposalsByPdfPage<T extends { id: number; pdfStartPage: number }>(
  proposals: readonly T[],
) {
  return [...proposals].sort((left, right) =>
    left.pdfStartPage - right.pdfStartPage || left.id - right.id,
  )
}

export function nextProposalLimit(current: number, available: number) {
  return Math.min(current + PROPOSALS_PAGE_SIZE, available)
}
