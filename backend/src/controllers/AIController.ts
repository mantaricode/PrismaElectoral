import type { Request, Response, NextFunction } from 'express'
import { AppError } from '../errors.js'
import { AIService } from '../services/AIService.js'
import { CandidateRepository } from '../repositories/CandidateRepository.js'
import { CatalogRepository } from '../repositories/CatalogRepository.js'
import {
  aiComparisonQuestionSchema,
  emptyQuerySchema,
  entityIdParamsSchema,
  questionSchema,
} from '../validation/databaseSchemas.js'

const service = new AIService()
const candidates = new CandidateRepository()
const catalog = new CatalogRepository()

export const askCandidate = async (request: Request, response: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(request.query)
    const { id } = entityIdParamsSchema.parse(request.params)
    const { question } = questionSchema.parse(request.body)
    if (!await candidates.getCandidateProfile(id)) {
      throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró la persona solicitada en una fórmula presidencial.')
    }
    response.json(await service.answer(question, [id], undefined, true))
  } catch (error) {
    next(error)
  }
}

export const askQuestion = async (request: Request, response: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(request.query)
    const { question } = questionSchema.parse(request.body)
    response.json(await service.answerAcrossCandidates(question))
  } catch (error) {
    next(error)
  }
}

export const askComparison = async (request: Request, response: Response, next: NextFunction) => {
  try {
    emptyQuerySchema.parse(request.query)
    const { candidateIds, topicIds, question } = aiComparisonQuestionSchema.parse(request.body)
    const [availableCandidates, availableTopics] = await Promise.all([
      candidates.listCandidates(),
      catalog.listTopics(),
    ])
    const candidateIdsAvailable = new Set(availableCandidates.map((candidate) => candidate.id))
    const topicIdsAvailable = new Set(availableTopics.map((topic) => topic.id))
    if (candidateIds.some((id) => !candidateIdsAvailable.has(id))) {
      throw new AppError(400, 'INVALID_CANDIDATE', 'Una de las personas seleccionadas no está disponible en una fórmula presidencial.')
    }
    if (topicIds.some((id) => !topicIdsAvailable.has(id))) {
      throw new AppError(400, 'INVALID_TOPIC', 'Uno de los temas seleccionados no está disponible.')
    }
    response.json(await service.answer(question, candidateIds, topicIds, false, true))
  } catch (error) {
    next(error)
  }
}
