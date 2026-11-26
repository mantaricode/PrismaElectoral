import { CatalogRepository } from '../repositories/CatalogRepository.js'
import type { PartyCatalogQuery, SourceCatalogQuery } from '../validation/databaseSchemas.js'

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
}
