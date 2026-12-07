import { beforeEach, describe, expect, it, vi } from 'vitest'

const repository = vi.hoisted(() => ({
  getComparisonParties: vi.fn(),
  getComparisonTopics: vi.fn(),
  getVerifiedProposals: vi.fn(),
  getComparisonProposalStats: vi.fn(),
}))
vi.mock('../repositories/CatalogRepository.js', () => ({
  CatalogRepository: vi.fn(function CatalogRepositoryMock() { return repository }),
}))

import { ComparisonService } from './ComparisonService.js'

describe('ComparisonService', () => {
  beforeEach(() => {
    repository.getComparisonParties.mockReset().mockResolvedValue([
      { id: 1, name: 'Partido A', acronym: 'PA' },
      { id: 2, name: 'Partido B', acronym: 'PB' },
    ])
    repository.getComparisonTopics.mockReset().mockResolvedValue([
      { id: 5, dimension: 'SOCIAL', name: 'Educación' },
    ])
    repository.getVerifiedProposals.mockReset().mockResolvedValue([{
      partyId: 1,
      partyName: 'Partido A',
      period: '2026-2031',
      planId: 10,
      planUrl: 'documents/planes/plan.pdf',
      proposalId: 20,
      title: 'Propuesta A',
      summary: 'Resumen documentado.',
      citation: 'Cita textual.',
      pdfStartPage: 12,
      metaText: null,
      hasMeta: true,
      hasDeadline: false,
      hasBudget: false,
      hasResponsible: false,
      verificacion: 'AUTOMATICA',
      indicatorCount: 1,
      topicId: 5,
      dimension: 'SOCIAL',
      topicName: 'Educación',
      primaryTopic: true,
      source: null,
    }])
    repository.getComparisonProposalStats.mockReset().mockResolvedValue([
      { partyId: 1, topicId: 5, planLoaded: true, total: 2, verificadas: 1, no_verificadas: 1 },
      { partyId: 2, topicId: 5, planLoaded: true, total: 0, verificadas: 0, no_verificadas: 0 },
    ])
  })

  it('devuelve propuestas verificadas y conteos de las no verificadas excluidas', async () => {
    const result = await new ComparisonService().compare([1, 2], [5])
    const [partyA, partyB] = result.topics[0]!.parties

    expect(partyA).toMatchObject({
      party: { id: 1, name: 'Partido A' },
      total: 2,
      verificadas: 1,
      no_verificadas: 1,
      excludedUnverifiedCount: 1,
      proposals: [{
        title: 'Propuesta A',
        verificacion: 'AUTOMATICA',
        plan: { planId: 10 },
      }],
    })
    expect(partyB).toMatchObject({
      total: 0,
      verificadas: 0,
      no_verificadas: 0,
      status: 'sin propuestas verificadas cargadas',
      proposals: [],
    })
    expect(JSON.stringify(result)).not.toContain('el plan no aborda')
  })
})
