import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { config } from './config.js'
import { apiRouter } from './routes/api.js'
import { errorHandler } from './middleware/errorHandler.js'
import { pool } from './db/pool.js'
import { emptyQuerySchema } from './validation/databaseSchemas.js'

export const app = express()
app.disable('x-powered-by')
app.set('trust proxy', config.TRUST_PROXY_HOPS ?? 0)
app.use(helmet())
app.use(cors({
  origin: (origin, callback) => callback(null, origin === new URL(config.FRONTEND_URL).origin),
  credentials: true,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
}))
app.use(express.json({ limit: '16kb' }))

app.get('/api/health', async (_request, response) => {
  emptyQuerySchema.parse(_request.query)
  let database: 'connected' | 'unavailable' | 'not_configured' = 'not_configured'
  if (pool) {
    try { await pool.query('SELECT 1'); database = 'connected' }
    catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : 'unknown'
      console.error('Database health check failed:', code)
      database = 'unavailable'
    }
  }
  response.status(database === 'connected' ? 200 : 503).json({
    status: database === 'connected' ? 'ok' : 'degraded',
    database,
    aiConfigured: Boolean(process.env.AI_API_KEY),
  })
})

app.use('/api', apiRouter)
app.use((_request, response) => {
  response.status(404).json({ error: { code: 'NOT_FOUND', message: 'No se encontró el recurso solicitado.' } })
})
app.use(errorHandler)
