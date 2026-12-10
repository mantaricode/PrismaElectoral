import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const service = vi.hoisted(() => ({ compare: vi.fn() }))
vi.mock('../services/ComparisonService.js', () => ({
  ComparisonService: vi.fn(function ComparisonServiceMock() { return service }),
}))

import { app } from '../app.js'

describe('comparador público de propuestas', () => {
  beforeEach(() => {
    service.compare.mockReset().mockResolvedValue({
      topics: [{
        id: 3,
        dimension: 'SOCIAL',
        name: 'Educación',
        parties: [{
          party: { id: 1, name: 'Partido A', acronym: 'PA' },
          planLoaded: false,
          total: 0,
          verificadas: 0,
          no_verificadas: 0,
          excludedUnverifiedCount: 0,
          status: 'sin propuestas verificadas cargadas',
          proposals: [],
          concretion: { proposalCount: 0, withMeta: 0, withDeadline: 0, withBudget: 0, withIndicators: 0 },
        }],
      }],
    })
  })

  it('devuelve propuestas y conteos neutrales por tema y partido', async () => {
    const body = { partyIds: [1, 2], topicIds: [3] }
    const response = await request(app).post('/api/comparisons').send(body)
    expect(response.status).toBe(200)
    expect(response.body.topics[0].parties[0].concretion).toEqual({
      proposalCount: 0,
      withMeta: 0,
      withDeadline: 0,
      withBudget: 0,
      withIndicators: 0,
    })
    expect(response.body.topics[0].parties[0].status).toBe('sin propuestas verificadas cargadas')
    expect(JSON.stringify(response.body)).not.toContain('el plan no aborda')
    expect(service.compare).toHaveBeenCalledWith(body.partyIds, body.topicIds)
    expect(JSON.stringify(response.body)).not.toMatch(/ranking|puntaje|score/i)
  })

  it('rechaza entrada inválida antes de consultar el servicio', async () => {
    for (const body of [
      { partyIds: [1], topicIds: [3] },
      { partyIds: [1, 2, 3], topicIds: [3] },
      { partyIds: [1, 2, 3, 4], topicIds: [3] },
      { partyIds: [1, 1], topicIds: [3] },
      { partyIds: [1, 2], topicIds: [] },
      { partyIds: [1, 2], topicIds: [3, 3] },
      { partyIds: [1, 2], topicIds: [3], extra: true },
    ]) {
      expect((await request(app).post('/api/comparisons').send(body)).status).toBe(400)
    }
    expect((await request(app).post('/api/comparisons?extra=true').send({
      partyIds: [1, 2],
      topicIds: [3],
    })).status).toBe(400)
    expect(service.compare).not.toHaveBeenCalled()
  })
})
