import express from 'express'
import type { PoolConnection } from 'mysql2/promise'
import { errorHandler } from '../middleware/errorHandler.js'
import { createCrudRouter } from '../routes/crud.js'
import { runWithScopedConnection } from '../db/transaction.js'

export function createCrudIntegrationApp(connection: PoolConnection) {
  const app = express()
  app.use(express.json({ limit: '16kb' }))
  app.use((_request, _response, next) => {
    runWithScopedConnection(connection, () => next())
  })
  app.use('/api', createCrudRouter())
  app.use((_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'No se encontró el recurso solicitado.' } })
  })
  app.use(errorHandler)
  return app
}
