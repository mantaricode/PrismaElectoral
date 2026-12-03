import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getCandidateProfile: vi.fn(),
  listCandidates: vi.fn(),
  listTopics: vi.fn(),
  getVerifiedProposals: vi.fn(),
  generateAnswer: vi.fn(),
}))

vi.mock('../repositories/CandidateRepository.js', () => ({
  CandidateRepository: vi.fn(function CandidateRepositoryMock() {
    return {
      getCandidateProfile: mocks.getCandidateProfile,
      listCandidates: mocks.listCandidates,
    }
  }),
}))
vi.mock('../repositories/CatalogRepository.js', () => ({
  CatalogRepository: vi.fn(function CatalogRepositoryMock() {
    return {
      listTopics: mocks.listTopics,
      getVerifiedProposals: mocks.getVerifiedProposals,
    }
  }),
}))
vi.mock('../ai/provider.js', () => ({
  generateAnswer: mocks.generateAnswer,
}))

import { AIService } from './AIService.js'

const profile = {
  id: 8,
  name: 'Persona ficticia',
  party: { id: 4, name: 'Partido ficticio' },
  casos: [],
}
const proposal = {
  partyId: 4,
  partyName: 'Partido ficticio',
  period: '2026-2031',
  topicName: 'Educación',
  dimension: 'SOCIAL',
  title: 'Propuesta ficticia',
  summary: 'Resumen documentado.',
  citation: 'Cita literal.',
  pdfStartPage: 7,
  proposalId: 20,
  verificacion: 'AUTOMATICA',
  source: {
    id: 5,
    name: 'Plan ficticio',
    category: 'OFICIAL',
    subtype: 'PLAN_GOBIERNO',
    url: 'https://example.test/plan.pdf',
    description: null,
    iconUrl: null,
  },
}

describe('AIService', () => {
  beforeEach(() => {
    mocks.getCandidateProfile.mockReset().mockResolvedValue(profile)
    mocks.listCandidates.mockReset().mockResolvedValue([profile])
    mocks.listTopics.mockReset().mockResolvedValue([{ id: 2, dimension: 'SOCIAL', name: 'Educación' }])
    mocks.getVerifiedProposals.mockReset().mockResolvedValue([{ ...proposal, topicId: 2 }])
    mocks.generateAnswer.mockReset().mockResolvedValue({
      answer: 'El plan incluye la propuesta citada (p. 7) [F5].',
      providerMs: 12,
    })
  })

  it('construye contexto con propuestas verificadas y valida sus citas', async () => {
    const result = await new AIService().answer('¿Qué incluye el plan?', [8], [2])

    expect(mocks.getVerifiedProposals).toHaveBeenCalledWith([4], [2])
    expect(mocks.generateAnswer).toHaveBeenCalledWith(
      expect.stringContaining('Cada afirmación sobre propuestas debe citar el documento y la página PDF'),
      expect.stringContaining('"Cita literal." (página PDF 7)'),
      false,
      ['Educación'],
      false,
    )
    expect(mocks.generateAnswer.mock.calls[0]?.[1])
      .toContain('Verificación: verificada automáticamente contra el PDF.')
    expect(result).toMatchObject({
      answer: 'El plan incluye la propuesta citada (p. 7) [F5].',
      evidenceAvailable: true,
      sources: [{ id: 5, title: 'Plan ficticio', url: 'https://example.test/plan.pdf' }],
      mode: 'ai',
      propuestas: [{
        id: 20,
        title: 'Propuesta ficticia',
        verificacion: 'AUTOMATICA',
        verificationNote: 'verificada automáticamente contra el PDF',
      }],
    })
  })

  it('no solicita afirmaciones al modelo si no hay fuente documental asociada', async () => {
    mocks.getVerifiedProposals.mockResolvedValueOnce([{ ...proposal, topicId: 2, source: null }])
    const result = await new AIService().answer('¿Qué incluye el plan?', [8], [2])

    expect(mocks.generateAnswer).not.toHaveBeenCalled()
    expect(result).toMatchObject({
      evidenceAvailable: false,
      sources: [],
      mode: 'evidence-only',
    })
  })

  it('añade casos con medio y fecha a las fuentes admitidas para cita', async () => {
    mocks.getVerifiedProposals.mockResolvedValueOnce([])
    mocks.getCandidateProfile.mockResolvedValueOnce({
      ...profile,
      casos: [{
        titulo: 'Caso documentado',
        estado: 'INVESTIGACION',
        fechaPublicacion: '2026-01-15',
        source: {
          id: 6,
          name: 'Medio ficticio',
          category: 'TERCIARIA',
          subtype: 'MEDIO',
          url: 'https://example.test/case',
        },
      }],
    })
    mocks.generateAnswer.mockResolvedValueOnce({
      answer: 'El registro fue publicado el 2026-01-15 por el medio citado [F6].',
      providerMs: 10,
    })

    const result = await new AIService().answer('¿Qué casos constan?', [8], undefined, true)
    expect(result).toMatchObject({
      evidenceAvailable: true,
      sources: [{ id: 6, title: 'Medio ficticio', publishedAt: '2026-01-15' }],
    })
    expect(mocks.generateAnswer.mock.calls[0]?.[1]).toContain('fecha de publicación: 2026-01-15')
  })
})
