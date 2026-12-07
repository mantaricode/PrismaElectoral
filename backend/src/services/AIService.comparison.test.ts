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
    repository.getVerifiedProposals.mockReset().mockResolvedValue([
      {
        partyId: 1,
        partyName: 'Partido A',
        planId: 10,
        period: '2026-2031',
        planUrl: 'https://example.test/plan.pdf',
        proposalId: 20,
        title: 'Propuesta A',
        summary: 'Resumen documentado.',
        citation: 'Cita textual.',
        pdfStartPage: 12,
        metaText: 'Meta',
        hasMeta: true,
        hasDeadline: true,
        hasBudget: false,
        hasResponsible: true,
        verificacion: 'AUTOMATICA',
        indicatorCount: 1,
        topicId: 5,
        dimension: 'SOCIAL',
        topicName: 'Educación',
        primaryTopic: true,
        source: null,
      },
    ])
    repository.getComparisonProposalStats.mockReset().mockResolvedValue([
      { partyId: 1, topicId: 5, planLoaded: true, total: 1, verificadas: 1, no_verificadas: 0 },
      { partyId: 2, topicId: 5, planLoaded: true, total: 0, verificadas: 0, no_verificadas: 0 },
    ])
  })

  it('devuelve propuestas y cantidades neutrales, incluyendo partidos sin propuestas', async () => {
    const result = await new ComparisonService().compare([1, 2], [5])
    const [partyA, partyB] = result.topics[0]!.parties

    expect(partyA).toMatchObject({
      party: { id: 1, name: 'Partido A' },
      proposals: [{
        title: 'Propuesta A',
        pdfStartPage: 12,
        verificacion: 'AUTOMATICA',
        verificationNote: 'verificada automáticamente contra el PDF',
      }],
      concretion: {
        proposalCount: 1,
        withMeta: 1,
        withDeadline: 1,
        withBudget: 0,
        withIndicators: 1,
      },
    })
    expect(partyB).toMatchObject({
      party: { id: 2, name: 'Partido B' },
      proposals: [],
      concretion: { proposalCount: 0, withMeta: 0, withDeadline: 0, withBudget: 0, withIndicators: 0 },
    })
    expect(JSON.stringify(result)).not.toMatch(/ranking|puntaje|score/i)
  })

  it('rechaza una organización o tema inexistente', async () => {
    repository.getComparisonParties.mockResolvedValueOnce([{ id: 1, name: 'Partido A' }])
    await expect(new ComparisonService().compare([1, 2], [5])).rejects.toMatchObject({ code: 'INVALID_PARTY' })
  })
})
