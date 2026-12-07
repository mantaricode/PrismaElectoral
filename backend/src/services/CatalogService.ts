import { AppError } from '../errors.js'
import { CatalogRepository } from '../repositories/CatalogRepository.js'
import type {
  OrganizationQuery,
  PartyCatalogQuery,
  PartyPlanQuery,
  SourceCatalogQuery,
} from '../validation/databaseSchemas.js'

export class CatalogService {
  constructor(private readonly repository = new CatalogRepository()) {}

  async listParties(filters: PartyCatalogQuery) {
    const offset = (filters.page - 1) * filters.limit
    const result = await this.repository.listParties(filters, offset)
    return {
      data: result.data,
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total: result.total,
        totalPages: result.total === 0 ? 0 : Math.ceil(result.total / filters.limit),
      },
    }
  }

  async listSources(filters: SourceCatalogQuery) {
    const offset = (filters.page - 1) * filters.limit
    const result = await this.repository.listSources(filters, offset)
    return {
      data: result.data,
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total: result.total,
        totalPages: result.total === 0 ? 0 : Math.ceil(result.total / filters.limit),
      },
    }
  }

  getParty(id: number) {
    return this.repository.getParty(id)
  }

  async getPartyPlan(id: number, filters: PartyPlanQuery) {
    if (!await this.repository.partyExists(id)) {
      throw new AppError(404, 'PARTY_NOT_FOUND', 'No se encontró la organización política solicitada.')
    }
    const plans = await this.repository.getPartyPlan(id, filters)
    return {
      plan: plans[0] ?? null,
      plan_cargado: plans.length > 0,
      plans,
    }
  }

  async getOrganization(id: number, filters: OrganizationQuery) {
    if (!await this.repository.partyExists(id)) {
      throw new AppError(404, 'PARTY_NOT_FOUND', 'No se encontró la organización política solicitada.')
    }
    return this.repository.getOrganization(id, filters)
  }

  listTopics() {
    return this.repository.listTopics()
  }

  getSource(id: number) {
    return this.repository.getSource(id)
  }
}
