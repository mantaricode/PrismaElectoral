import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const service = vi.hoisted(() => ({
  list: vi.fn(),
  getProfile: vi.fn(),
}))

vi.mock('../services/CandidateService.js', () => ({
  CandidateService: vi.fn(function CandidateServiceMock() { return service }),
}))

import { app } from '../app.js'

const candidate = {
  id: 8,
  name: 'Persona candidata',
  photoUrl: null,
  cargo: 'PRESIDENTE',
  estadoInscripcion: 'INSCRITA',
  party: { id: 3, name: 'Partido de prueba', siglas: 'PDP', logoUrl: null },
}

describe('endpoints públicos de personas candidatas', () => {
  beforeEach(() => {
    service.list.mockReset().mockResolvedValue([candidate])
    service.getProfile.mockReset().mockResolvedValue({
      ...candidate,
      party: { ...candidate.party, description: null },
      hojaVida: null,
      trayectoria: [],
      declaraciones: null,
      casos: [],
      videos: [],
    })
  })

  it('lista únicamente integrantes de la fórmula presidencial', async () => {
    const response = await request(app).get('/api/candidates?search=Persona')
    expect(response.status).toBe(200)
    expect(response.body).toEqual([candidate])
    expect(service.list).toHaveBeenCalledWith('Persona')
    expect(JSON.stringify(response.body)).not.toContain('dni')
  })

  it('devuelve perfil completo sin exponer el DNI', async () => {
    const response = await request(app).get('/api/candidates/8')
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      id: 8,
      cargo: 'PRESIDENTE',
      party: { id: 3, name: 'Partido de prueba' },
      hojaVida: null,
      trayectoria: [],
      declaraciones: null,
      casos: [],
      videos: [],
    })
    expect(response.body).not.toHaveProperty('dni')
    expect(service.getProfile).toHaveBeenCalledWith(8)
  })

  it('rechaza parámetros y rutas inválidas antes de llamar al servicio', async () => {
    for (const path of [
      '/api/candidates?unknown=value',
      '/api/candidates?search=',
      '/api/candidates/0',
      '/api/candidates/no-es-id',
      '/api/candidates/8?unknown=value',
    ]) {
      expect((await request(app).get(path)).status, path).toBe(400)
    }
    expect(service.list).not.toHaveBeenCalled()
    expect(service.getProfile).not.toHaveBeenCalled()
  })

  it('responde 404 cuando el id no pertenece a una fórmula presidencial', async () => {
    service.getProfile.mockResolvedValueOnce(null)
    const response = await request(app).get('/api/candidates/404')
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('CANDIDATE_NOT_FOUND')
  })
})
