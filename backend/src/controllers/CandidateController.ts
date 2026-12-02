import type { Request, Response, NextFunction } from 'express'
import { AppError } from '../errors.js'
import { CandidateRepository } from '../repositories/CandidateRepository.js'
import { candidateQuerySchema, entityIdParamsSchema, proposalQuerySchema } from '../validation/databaseSchemas.js'

const repository = new CandidateRepository()

export const listCandidates = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { search } = candidateQuerySchema.parse(request.query)
    response.json(await repository.list(search))
  } catch (error) { next(error) }
}

export const listPresidentialCandidates = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { search } = candidateQuerySchema.parse(request.query)
    response.json(await repository.listPresidential(search))
  } catch (error) { next(error) }
}

export const getCandidate = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse({ id: Number(request.params.id) })
    const candidate = await repository.findById(id)
    if (!candidate) throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró la candidatura solicitada.')
    const [plans, proposals, antecedents, sources, partySources] = await Promise.all([
      repository.getPlans(id), repository.getProposals([id]), repository.getAntecedents(id),
      repository.getCandidateSources(id), candidate.party ? repository.getPartySources(candidate.party.id) : Promise.resolve([]),
    ])
    response.json({ ...candidate, sources, party: candidate.party ? { ...candidate.party, sources: partySources } : null, plans, proposals, antecedents })
  } catch (error) { next(error) }
}

export const getAntecedents = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse({ id: Number(request.params.id) })
    if (!await repository.findById(id)) throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró la candidatura solicitada.')
    response.json(await repository.getAntecedents(id))
  } catch (error) { next(error) }
}

export const getPlans = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse({ id: Number(request.params.id) })
    if (!await repository.findById(id)) throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró la candidatura solicitada.')
    response.json(await repository.getPlans(id))
  } catch (error) { next(error) }
}

export const getProposals = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse({ id: Number(request.params.id) })
    const { topicId } = proposalQuerySchema.parse(request.query)
    if (!await repository.findById(id)) throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró la candidatura solicitada.')
    response.json(await repository.getProposals([id], topicId ? [topicId] : undefined))
  } catch (error) { next(error) }
}

export const getConflicts = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse({ id: Number(request.params.id) })
    if (!await repository.findById(id)) throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró la candidatura solicitada.')
    response.json(await repository.getConflicts(id))
  } catch (error) { next(error) }
}

export const getTopics = async (_request: Request, response: Response, next: NextFunction) => {
  try { response.json(await repository.getTopics()) } catch (error) { next(error) }
}

export const getSource = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse({ id: Number(request.params.id) })
    const source = await repository.getSource(id)
    if (!source) throw new AppError(404, 'SOURCE_NOT_FOUND', 'No se encontró la fuente solicitada.')
    response.json(source)
  } catch (error) { next(error) }
}

export const getParty = async (request: Request, response: Response, next: NextFunction) => {
  try {
    const { id } = entityIdParamsSchema.parse({ id: Number(request.params.id) })
    const party = await repository.getParty(id)
    if (!party) throw new AppError(404, 'PARTY_NOT_FOUND', 'No se encontró la organización política solicitada.')
    response.json({ ...party, sources: await repository.getPartySources(id) })
  } catch (error) { next(error) }
}
