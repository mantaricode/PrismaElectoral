import type { Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { AppError } from '../errors.js'
import { AIService } from '../services/AIService.js'
import { CandidateRepository } from '../repositories/CandidateRepository.js'

const service = new AIService()
const repository = new CandidateRepository()
const positiveId = z.number().int().positive()
const comparisonSchema = z.object({
  candidateIds: z.array(positiveId).length(2),
  topicIds: z.array(positiveId).min(1).max(20),
})
const questionSchema = z.object({
  question: z.string().trim().min(3).max(1000),
})

async function validateSelection(candidateIds: number[], topicIds: number[]) {
  if (candidateIds[0] === candidateIds[1]) throw new AppError(400, 'DUPLICATE_CANDIDATES', 'Selecciona dos candidaturas diferentes.')
  if (new Set(topicIds).size !== topicIds.length) throw new AppError(400, 'DUPLICATE_TOPICS', 'No repitas los temas seleccionados.')
  const [candidates, topics] = await Promise.all([repository.list(), repository.getTopics()])
  const candidateSet = new Set(candidates.map((candidate) => candidate.id))
  const topicSet = new Set(topics.map((topic) => topic.id))
  if (candidateIds.some((id) => !candidateSet.has(id))) throw new AppError(400, 'INVALID_CANDIDATE', 'Una de las candidaturas seleccionadas no está disponible.')
  if (topicIds.some((id) => !topicSet.has(id))) throw new AppError(400, 'INVALID_TOPIC', 'Uno de los temas seleccionados no está disponible.')
}

export const compareCandidates = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { candidateIds, topicIds } = comparisonSchema.parse(request.body)
    await validateSelection(candidateIds, topicIds)
    response.json(await service.compare(candidateIds, topicIds))
  } catch (error) { next(error) }
}

export const askCandidate = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const candidateId = z.coerce.number().int().positive().parse(request.params.id)
    const { question } = questionSchema.parse(request.body)
    if (!await repository.findById(candidateId)) throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró la candidatura solicitada.')
    response.json(await service.answer(question, [candidateId], undefined, true))
  } catch (error) { next(error) }
}

export const askQuestion = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { question } = questionSchema.parse(request.body)
    response.json(await service.answerAcrossCandidates(question))
  } catch (error) { next(error) }
}

export const askComparison = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { candidateIds, topicIds } = comparisonSchema.parse(request.body)
    const { question } = questionSchema.parse(request.body)
    await validateSelection(candidateIds, topicIds)
    response.json(await service.answer(question, candidateIds, topicIds, false, true))
  } catch (error) { next(error) }
}
