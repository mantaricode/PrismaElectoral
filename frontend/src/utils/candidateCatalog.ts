import type { CandidateSummary } from '../types'

interface CandidateFilters {
  search: string
  partyId: number | null
  cargo: CandidateSummary['cargo'] | ''
}

function normalizeText(value: string) {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es')
}

export function filterCandidates(candidates: CandidateSummary[], filters: CandidateFilters) {
  const query = normalizeText(filters.search)
  return candidates.filter((candidate) => (
    (!query || normalizeText(candidate.name).includes(query)) &&
    (filters.partyId === null || candidate.party.id === filters.partyId) &&
    (!filters.cargo || candidate.cargo === filters.cargo)
  ))
}

export function paginateItems<T>(items: T[], page: number, pageSize: number) {
  const start = (page - 1) * pageSize
  return items.slice(start, start + pageSize)
}
