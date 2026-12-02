import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { askCandidate, askComparison, askQuestion, compareCandidates } from '../controllers/AIController.js'
import { getAntecedents, getCandidate, getConflicts, getParty, getPlans, getProposals, getSource, getTopics, listCandidates, listPresidentialCandidates } from '../controllers/CandidateController.js'
import { listParties, listSources } from '../controllers/CatalogController.js'
import { adminAuthRouter } from './adminAuth.js'
import { createCrudRouter } from './crud.js'

export const apiRouter = Router()
const aiLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Se alcanzó el límite temporal de consultas. Espera un momento antes de reintentar.' } },
})

apiRouter.use('/admin/auth', adminAuthRouter)
apiRouter.get('/candidates', listCandidates)
apiRouter.get('/candidates/presidential', listPresidentialCandidates)
apiRouter.get('/candidates/:id', getCandidate)
apiRouter.get('/candidates/:id/antecedents', getAntecedents)
apiRouter.get('/candidates/:id/plans', getPlans)
apiRouter.get('/candidates/:id/proposals', getProposals)
apiRouter.get('/candidates/:id/conflicts', getConflicts)
apiRouter.get('/parties', listParties)
apiRouter.get('/parties/:id', getParty)
apiRouter.get('/topics', getTopics)
apiRouter.get('/sources', listSources)
apiRouter.get('/sources/:id', getSource)
apiRouter.post('/comparisons', aiLimit, compareCandidates)
apiRouter.post('/ai/questions', aiLimit, askQuestion)
apiRouter.post('/ai/candidates/:id/questions', aiLimit, askCandidate)
apiRouter.post('/ai/comparisons/questions', aiLimit, askComparison)
apiRouter.use(createCrudRouter())
