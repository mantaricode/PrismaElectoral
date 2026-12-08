import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const service = vi.hoisted(() => ({
  listParties: vi.fn(),
  getParty: vi.fn(),
  getPartyPlan: vi.fn(),
  getOrganization: vi.fn(),
  listTopics: vi.fn(),
  listSources: vi.fn(),
  getSource: vi.fn(),
}))

vi.mock('../services/CatalogService.js', () => ({
  CatalogService: vi.fn(function CatalogServiceMock() { return service }),
}))

import { app } from '../app.js'

describe('endpoints públicos de catálogos y partidos', () => {
  beforeEach(() => {
    service.listParties.mockReset().mockImplementation((filters) => Promise.resolve({
      data: [{
        id: 2,
        name: 'Partido de prueba',
        acronym: 'PDP',
        presidentLeader: null,
        shortDescription: null,
        logoUrl: null,
      }],
      pagination: { page: filters.page, limit: filters.limit, total: 1, totalPages: 1 },
    }))
    service.getParty.mockReset().mockResolvedValue({
      id: 2,
      name: 'Partido de prueba',
      history: { origin: null, trajectory: null, scenario2026: null },
      ideology: { summary: null, position: null, source: null, labels: [] },
      directors: [],
      sources: [],
    })
    service.getPartyPlan.mockReset().mockResolvedValue({
      plan: null,
      plan_cargado: false,
      plans: [],
    })
    service.getOrganization.mockReset().mockResolvedValue([])
    service.listTopics.mockReset().mockResolvedValue([{ id: 1, dimension: 'SOCIAL', name: 'Educación' }])
    service.listSources.mockReset().mockResolvedValue({
      data: [{ id: 4, name: 'Fuente', category: 'OFICIAL', subtype: 'PORTAL', url: 'https://example.test' }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    })
    service.getSource.mockReset().mockResolvedValue({
      id: 4, name: 'Fuente', category: 'OFICIAL', subtype: 'PORTAL', url: 'https://example.test',
    })
  })

  it('lista y filtra partidos con paginación', async () => {
    const response = await request(app).get('/api/parties?search=Partido&page=2&limit=5')
    expect(response.status).toBe(200)
    expect(response.body.pagination).toMatchObject({ page: 2, limit: 5, total: 1 })
    expect(service.listParties).toHaveBeenCalledWith({
      search: 'Partido', page: 2, limit: 5,
    })
  })

  it('devuelve ficha del partido con historia, ideología, directivos y fuentes', async () => {
    const response = await request(app).get('/api/parties/2')
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      id: 2,
      history: { origin: null, trajectory: null, scenario2026: null },
      ideology: { labels: [] },
      directors: [],
      sources: [],
    })
  })

  it('devuelve plan y propuestas con filtros de dimensión y tema', async () => {
    const response = await request(app).get('/api/parties/2/plan?dimension=SOCIAL&topicId=1')
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ plan: null, plan_cargado: false, plans: [] })
    expect(service.getPartyPlan).toHaveBeenCalledWith(2, { dimension: 'SOCIAL', topicId: 1 })
  })

  it('devuelve organización en tarjetas simples y transmite filtros', async () => {
    service.getOrganization.mockResolvedValueOnce([{
      candidateId: 8,
      name: 'Postulante',
      photoUrl: null,
      cargo: 'DIPUTADO',
      listNumber: 1,
      externalBiographyUrl: 'https://example.test/cv',
      district: { id: 3, name: 'Lima' },
    }])
    const response = await request(app).get('/api/parties/2/organization?cargo=DIPUTADO&distritoId=3')
    expect(response.status).toBe(200)
    expect(response.body[0]).toMatchObject({ cargo: 'DIPUTADO', listNumber: 1 })
    expect(response.body[0]).not.toHaveProperty('profile')
    expect(service.getOrganization).toHaveBeenCalledWith(2, { cargo: 'DIPUTADO', distritoId: 3 })
  })

  it('lista temas y fuentes para las pestañas oficial/terciaria', async () => {
    expect((await request(app).get('/api/topics')).body).toEqual([
      { id: 1, dimension: 'SOCIAL', name: 'Educación' },
    ])
    const sources = await request(app).get('/api/sources?category=OFICIAL&search=JNE')
    expect(sources.status).toBe(200)
    expect(sources.body.data[0]).toMatchObject({ category: 'OFICIAL' })
    expect(service.listSources).toHaveBeenCalledWith({
      category: 'OFICIAL', search: 'JNE', page: 1, limit: 20,
    })
    expect((await request(app).get('/api/sources/4')).status).toBe(200)
  })

  it('rechaza filtros, ids y consultas desconocidas', async () => {
    for (const path of [
      '/api/parties?sortBy=nombre%20DESC',
      '/api/parties?unknown=value',
      '/api/parties/0',
      '/api/parties/2?unknown=value',
      '/api/parties/2/plan?dimension=POLITICA',
      '/api/parties/2/plan?topicId=no-es-id',
      '/api/parties/2/organization?cargo=ALCALDE',
      '/api/parties/2/organization?distritoId=0',
      '/api/topics?unknown=value',
      '/api/sources?category=INTERNA',
      '/api/sources?unknown=value',
      '/api/sources/no-es-id',
      '/api/sources/4?unknown=value',
    ]) {
      expect((await request(app).get(path)).status, path).toBe(400)
    }
    expect(service.listParties).not.toHaveBeenCalled()
    expect(service.getParty).not.toHaveBeenCalled()
    expect(service.getPartyPlan).not.toHaveBeenCalled()
    expect(service.getOrganization).not.toHaveBeenCalled()
    expect(service.listTopics).not.toHaveBeenCalled()
    expect(service.listSources).not.toHaveBeenCalled()
    expect(service.getSource).not.toHaveBeenCalled()
  })

  it('responde 404 para partidos y fuentes inexistentes', async () => {
    service.getParty.mockResolvedValueOnce(null)
    service.getSource.mockResolvedValueOnce(null)
    expect((await request(app).get('/api/parties/404')).status).toBe(404)
    expect((await request(app).get('/api/sources/404')).status).toBe(404)
  })
})
