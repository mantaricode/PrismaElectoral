import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { askCandidate, askComparison, askQuestion } from '../controllers/AIController.js'
import { compareParties } from '../controllers/ComparisonController.js'
import { getPlanDocument } from '../controllers/PlanDocumentController.js'
import { getCandidate, listCandidates } from '../controllers/CandidateController.js'
import {
  getParty,
  getPartyOrganization,
  getPartyPlan,
  getSource,
  getTopics,
  listParties,
  listSources,
} from '../controllers/CatalogController.js'

export const apiRouter = Router()
const aiLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Se alcanzó el límite temporal de consultas. Espera un momento antes de reintentar.' } },
})

apiRouter.get('/candidates', listCandidates)
apiRouter.get('/candidates/:id', getCandidate)
apiRouter.get('/parties', listParties)
apiRouter.get('/parties/:id/plan', getPartyPlan)
apiRouter.get('/parties/:id/organization', getPartyOrganization)
apiRouter.get('/documents/planes/:planId', getPlanDocument)
apiRouter.get('/parties/:id', getParty)
apiRouter.get('/topics', getTopics)
apiRouter.get('/sources', listSources)
apiRouter.get('/sources/:id', getSource)
apiRouter.post('/comparisons', aiLimit, compareParties)
apiRouter.post('/ai/questions', aiLimit, askQuestion)
apiRouter.post('/ai/candidates/:id/questions', aiLimit, askCandidate)
apiRouter.post('/ai/comparisons/questions', aiLimit, askComparison)
