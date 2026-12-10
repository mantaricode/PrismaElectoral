export const PROPOSALS_PAGE_SIZE = 10

export function getProposalPageCount(total: number) {
  return Math.ceil(total / PROPOSALS_PAGE_SIZE)
}

export function getProposalsPage<T>(proposals: readonly T[], page: number) {
  const start = (page - 1) * PROPOSALS_PAGE_SIZE
  return proposals.slice(start, start + PROPOSALS_PAGE_SIZE)
}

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
