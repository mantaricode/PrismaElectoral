import type { Request, Response, NextFunction } from 'express'
import { AppError } from '../errors.js'
import { CandidateService } from '../services/CandidateService.js'
import { candidateQuerySchema, emptyQuerySchema, entityIdParamsSchema } from '../validation/databaseSchemas.js'

const service = new CandidateService()

export const listCandidates = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { search } = candidateQuerySchema.parse(request.query)
    response.json(await service.list(search))
  } catch (error) {
    next(error)
  }
}

export const getCandidate = async (request: Request, response: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(request.query)
    const { id } = entityIdParamsSchema.parse(request.params)
    const candidate = await service.getProfile(id)
    if (!candidate) throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró la persona solicitada en una fórmula presidencial.')
    response.json(candidate)
  } catch (error) {
    next(error)
  }
}
