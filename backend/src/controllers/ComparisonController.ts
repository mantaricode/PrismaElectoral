import type { Request, Response, NextFunction } from 'express'
import { ComparisonService } from '../services/ComparisonService.js'
import { comparisonRequestSchema, emptyQuerySchema } from '../validation/databaseSchemas.js'

const service = new ComparisonService()

export const compareParties = async (request: Request, response: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(request.query)
    const { partyIds, topicIds } = comparisonRequestSchema.parse(request.body)
    response.json(await service.compare(partyIds, topicIds))
  } catch (error) {
    next(error)
  }
}
