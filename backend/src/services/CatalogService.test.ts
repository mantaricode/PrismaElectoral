import { beforeEach, describe, expect, it, vi } from 'vitest'

const repository = vi.hoisted(() => ({
  partyExists: vi.fn(),
  getPartyPlan: vi.fn(),
}))
vi.mock('../repositories/CatalogRepository.js', () => ({
  CatalogRepository: vi.fn(function CatalogRepositoryMock() { return repository }),
}))

import { CatalogService } from './CatalogService.js'
import { partyPlanQuerySchema } from '../validation/databaseSchemas.js'

describe('CatalogService.getPartyPlan', () => {
  beforeEach(() => {
    repository.partyExists.mockReset().mockResolvedValue(true)
    repository.getPartyPlan.mockReset().mockResolvedValue([])
  })

  it('representa un partido existente sin plan con HTTP-ready null y false', async () => {
    const result = await new CatalogService().getPartyPlan(10, partyPlanQuerySchema.parse({}))

    expect(result).toEqual({ plan: null, plan_cargado: false, plans: [] })
  })

  it('incluye conteos por tema en el plan devuelto', async () => {
    const plan = {
      id: 8,
      proposals: [],
      topicStats: [{
        topicId: 3,
        dimension: 'SOCIAL',
        topic: 'Educación',
        total: 4,
        verificadas: 3,
        no_verificadas: 1,
      }],
    }
    repository.getPartyPlan.mockResolvedValueOnce([plan])

    const result = await new CatalogService().getPartyPlan(10, partyPlanQuerySchema.parse({}))

    expect(result).toEqual({ plan, plan_cargado: true, plans: [plan] })
    expect(result.plan?.topicStats[0]).toEqual({
      topicId: 3,
      dimension: 'SOCIAL',
      topic: 'Educación',
      total: 4,
      verificadas: 3,
      no_verificadas: 1,
    })
  })
})
