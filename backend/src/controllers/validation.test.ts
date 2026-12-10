import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../app.js'

describe('validación de entradas públicas', () => {
  it('rechaza comparaciones que no tienen exactamente dos partidos o no incluyen temas', async () => {
    const oneParty = await request(app).post('/api/comparisons').send({ partyIds: [1], topicIds: [1] })
    expect(oneParty.status).toBe(400)
    expect(oneParty.body.error.code).toBe('VALIDATION_ERROR')

    const threeParties = await request(app).post('/api/comparisons').send({ partyIds: [1, 2, 3], topicIds: [1] })
    expect(threeParties.status).toBe(400)
    expect(threeParties.body.error.code).toBe('VALIDATION_ERROR')

    const noTopics = await request(app).post('/api/comparisons').send({ partyIds: [1, 2], topicIds: [] })
    expect(noTopics.status).toBe(400)
    expect(noTopics.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rechaza organizaciones o temas repetidos en el comparador', async () => {
    const duplicateParties = await request(app).post('/api/comparisons').send({ partyIds: [1, 1], topicIds: [1] })
    expect(duplicateParties.status).toBe(400)
    expect(duplicateParties.body.error.code).toBe('VALIDATION_ERROR')

    const duplicateTopics = await request(app).post('/api/comparisons').send({ partyIds: [1, 2], topicIds: [1, 1] })
    expect(duplicateTopics.status).toBe(400)
    expect(duplicateTopics.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('devuelve un error 400 controlado para JSON malformado', async () => {
    const response = await request(app)
      .post('/api/comparisons')
      .set('Content-Type', 'application/json')
      .send('{')
    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('INVALID_JSON')
  })

  it('rechaza rutas que quedaron fuera del contrato de lectura nuevo', async () => {
    expect((await request(app).get('/api/candidates/1/conflicts')).status).toBe(404)
    expect((await request(app).get('/api/candidates/presidential')).status).toBe(400)
    expect((await request(app).get('/api/health?unknown=value')).status).toBe(400)
  })
})
