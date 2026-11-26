import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../app.js'

describe('validación de solicitudes de comparación', () => {
  it('rechaza consultas generales sin pregunta', async () => {
    const response = await request(app).post('/api/ai/questions').send({ question: '' })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rechaza una comparación con menos de dos candidatos', async () => {
    const response = await request(app).post('/api/comparisons').send({ candidateIds: [1], topicIds: [1] })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rechaza una comparación sin temas', async () => {
    const response = await request(app).post('/api/comparisons').send({ candidateIds: [1, 2], topicIds: [] })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rechaza seleccionar dos veces la misma candidatura', async () => {
    const response = await request(app).post('/api/comparisons').send({ candidateIds: [1, 1], topicIds: [1] })
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('DUPLICATE_CANDIDATES')
  })

  it('devuelve un error 400 controlado para JSON malformado', async () => {
    const response = await request(app).post('/api/comparisons').set('Content-Type', 'application/json').send('{')
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('INVALID_JSON')
  })

  it('valida el ID de candidatura antes de consultar conflictos', async () => {
    const response = await request(app).get('/api/candidates/not-an-id/conflicts')
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })
})
