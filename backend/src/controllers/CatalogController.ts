import type { Request, Response, NextFunction } from 'express'
import { CatalogService } from '../services/CatalogService.js'
import { partyCatalogQuerySchema, sourceCatalogQuerySchema } from '../validation/databaseSchemas.js'

const service = new CatalogService()

export const listParties = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const filters = partyCatalogQuerySchema.parse(request.query)
    response.json(await service.listParties(filters))
  } catch (error) { next(error) }
}

export const listSources = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const filters = sourceCatalogQuerySchema.parse(request.query)
    response.json(await service.listSources(filters))
  } catch (error) { next(error) }
}
