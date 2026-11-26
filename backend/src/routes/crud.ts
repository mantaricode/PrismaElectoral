import { Router } from 'express'
import { createAggregateHandler, createCrudHandlers } from '../controllers/CrudController.js'
import { requireAdminToken } from '../middleware/requireAdminToken.js'
import { crudResources } from '../repositories/CrudResourceRegistry.js'
import {
  antecedentWithEvidenceCreateSchema, conflictWithSourcesCreateSchema,
  planWithSourcesCreateSchema, proposalWithTopicsCreateSchema,
} from '../validation/databaseSchemas.js'

export function createCrudRouter() {
  const router = Router()
  for (const resource of Object.values(crudResources)) {
    const handlers = createCrudHandlers(resource)
    const keyPath = resource.keys.map(({ param }) => `:${param}`).join('/')

    router.get(resource.path, handlers.list)
    router.get(`${resource.path}/${keyPath}`, handlers.get)
    router.post(resource.path, requireAdminToken, handlers.create)
    router.put(`${resource.path}/${keyPath}`, requireAdminToken, handlers.update)
    router.delete(`${resource.path}/${keyPath}`, requireAdminToken, handlers.remove)
  }

  router.post(
    '/proposals/with-topics',
    requireAdminToken,
    createAggregateHandler(
      crudResources.proposals!,
      crudResources.proposalTopics!,
      'propuesta_id',
      proposalWithTopicsCreateSchema,
      'proposal',
      'topics',
    ),
  )
  router.post(
    '/plans/with-sources',
    requireAdminToken,
    createAggregateHandler(
      crudResources.plans!,
      crudResources.planSources!,
      'plan_id',
      planWithSourcesCreateSchema,
      'plan',
      'sources',
    ),
  )
  router.post(
    '/antecedents/with-evidence',
    requireAdminToken,
    createAggregateHandler(
      crudResources.antecedents!,
      crudResources.antecedentEvidence!,
      'antecedente_id',
      antecedentWithEvidenceCreateSchema,
      'antecedent',
      'evidences',
    ),
  )
  router.post(
    '/conflicts/with-sources',
    requireAdminToken,
    createAggregateHandler(
      crudResources.conflicts!,
      crudResources.conflictSources!,
      'conflicto_id',
      conflictWithSourcesCreateSchema,
      'conflict',
      'sources',
    ),
  )
  return router
}
