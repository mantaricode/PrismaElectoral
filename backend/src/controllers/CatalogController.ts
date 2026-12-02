import type { Request, Response, NextFunction } from 'express'
import { AppError } from '../errors.js'
import { CatalogService } from '../services/CatalogService.js'
import {
  entityIdParamsSchema,
  emptyQuerySchema,
  organizationQuerySchema,
  partyCatalogQuerySchema,
  partyPlanQuerySchema,
  sourceCatalogQuerySchema,
} from '../validation/databaseSchemas.js'

const service = new CatalogService()

export const listParties = async (request: Request, response: Response, next: NextFunction) => {
  try {
    response.json(await service.listParties(partyCatalogQuerySchema.parse(request.query)))
  } catch (error) {
    next(error)
  }
}

export const getParty = async (request: Request, response: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(request.query)
    const { id } = entityIdParamsSchema.parse(request.params)
    const party = await service.getParty(id)
    if (!party) throw new AppError(404, 'PARTY_NOT_FOUND', 'No se encontró la organización política solicitada.')
    response.json(party)
  } catch (error) {
    next(error)
  }
}

export const getPartyPlan = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse(request.params)
    const filters = partyPlanQuerySchema.parse(request.query)
    response.json(await service.getPartyPlan(id, filters))
  } catch (error) {
    next(error)
  }
}

export const getPartyOrganization = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse(request.params)
    const filters = organizationQuerySchema.parse(request.query)
    response.json(await service.getOrganization(id, filters))
  } catch (error) {
    next(error)
  }
}

export const getTopics = async (_request: Request, response: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(_request.query)
    response.json(await service.listTopics())
  } catch (error) {
    next(error)
  }
}

export const listSources = async (request: Request, response: Response, next: NextFunction) => {
  try {
    response.json(await service.listSources(sourceCatalogQuerySchema.parse(request.query)))
  } catch (error) {
    next(error)
  }
}

export const getSource = async (request: Request, response: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(request.query)
    const { id } = entityIdParamsSchema.parse(request.params)
    const source = await service.getSource(id)
    if (!source) throw new AppError(404, 'SOURCE_NOT_FOUND', 'No se encontró la fuente solicitada.')
    response.json(source)
  } catch (error) {
    next(error)
  }
}
