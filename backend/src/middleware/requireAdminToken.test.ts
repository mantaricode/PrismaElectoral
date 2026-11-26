import express from 'express'
import { describe, expect, it, vi } from 'vitest'
import request from 'supertest'

vi.mock('../config.js', () => ({ config: { ADMIN_API_TOKEN: undefined } }))

import { errorHandler } from './errorHandler.js'
import { requireAdminToken } from './requireAdminToken.js'

describe('requireAdminToken without configuration', () => {
  it('fails closed with 503 when no admin token is configured', async () => {
    const app = express()
    app.post('/write', requireAdminToken, (_request, response) => response.sendStatus(204))
    app.use(errorHandler)

    const response = await request(app).post('/write')
    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('WRITE_API_NOT_CONFIGURED')
  })
})
