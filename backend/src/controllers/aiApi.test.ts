import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const mocks = vi.hoisted(() => ({
  answer: vi.fn(),
  answerAcrossCandidates: vi.fn(),
  getCandidateProfile: vi.fn(),
  listCandidates: vi.fn(),
  listTopics: vi.fn(),
}))

vi.mock('../services/AIService.js', () => ({
  AIService: vi.fn(function AIServiceMock() {
    return {
      answer: mocks.answer,
      answerAcrossCandidates: mocks.answerAcrossCandidates,
    }
  }),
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
    return { listTopics: mocks.listTopics }
  }),
}))

import { app } from '../app.js'

describe('rutas de consulta de IA', () => {
  beforeEach(() => {
    mocks.answer.mockReset().mockResolvedValue({ answer: 'Respuesta [F1].', sources: [{ id: 1 }] })
    mocks.answerAcrossCandidates.mockReset().mockResolvedValue({ answer: 'Respuesta [F1].', sources: [{ id: 1 }] })
    mocks.getCandidateProfile.mockReset().mockResolvedValue({ id: 1, name: 'Persona', party: { id: 4 } })
    mocks.listCandidates.mockReset().mockResolvedValue([{ id: 1 }, { id: 2 }])
    mocks.listTopics.mockReset().mockResolvedValue([{ id: 3, name: 'Educación' }])
  })

  it('atiende preguntas generales, de una persona y de comparación', async () => {
    const general = await request(app).post('/api/ai/questions').send({ question: '¿Qué propone el plan?' })
    expect(general.status).toBe(200)
    expect(mocks.answerAcrossCandidates).toHaveBeenCalledWith('¿Qué propone el plan?')

    const candidate = await request(app).post('/api/ai/candidates/1/questions').send({ question: '¿Qué información está disponible?' })
    expect(candidate.status).toBe(200)
    expect(mocks.answer).toHaveBeenCalledWith('¿Qué información está disponible?', [1], undefined, true)

    const comparison = await request(app).post('/api/ai/comparisons/questions').send({
      candidateIds: [1, 2],
      topicIds: [3],
      question: '¿Qué diferencias documentadas existen?',
    })
    expect(comparison.status).toBe(200)
    expect(mocks.answer).toHaveBeenLastCalledWith('¿Qué diferencias documentadas existen?', [1, 2], [3], false, true)
  })

  it('valida body, ids, temas y query string en todas las rutas de IA', async () => {
    expect((await request(app).post('/api/ai/questions').send({ question: '' })).status).toBe(400)
    expect((await request(app).post('/api/ai/questions?extra=1').send({ question: 'Pregunta válida' })).status).toBe(400)
    expect((await request(app).post('/api/ai/candidates/no-id/questions').send({ question: 'Pregunta válida' })).status).toBe(400)
    expect((await request(app).post('/api/ai/candidates/1/questions?extra=1').send({ question: 'Pregunta válida' })).status).toBe(400)
    expect((await request(app).post('/api/ai/comparisons/questions').send({
      candidateIds: [1, 1],
      topicIds: [3],
      question: 'Pregunta válida',
    })).status).toBe(400)
    expect((await request(app).post('/api/ai/comparisons/questions').send({
      candidateIds: [1, 2],
      topicIds: [],
      question: 'Pregunta válida',
    })).status).toBe(400)
    expect(mocks.answer).not.toHaveBeenCalled()
    expect(mocks.answerAcrossCandidates).not.toHaveBeenCalled()
  })

  it('rechaza ids de candidaturas y temas fuera del catálogo', async () => {
    mocks.listCandidates.mockResolvedValueOnce([{ id: 1 }])
    expect((await request(app).post('/api/ai/comparisons/questions').send({
      candidateIds: [1, 2],
      topicIds: [3],
      question: 'Pregunta válida',
    })).status).toBe(400)

    mocks.listCandidates.mockResolvedValueOnce([{ id: 1 }, { id: 2 }])
    mocks.listTopics.mockResolvedValueOnce([])
    expect((await request(app).post('/api/ai/comparisons/questions').send({
      candidateIds: [1, 2],
      topicIds: [3],
      question: 'Pregunta válida',
    })).status).toBe(400)
  })
})
