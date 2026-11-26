import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const repository = vi.hoisted(() => ({
  listParties: vi.fn(),
  listSources: vi.fn(),
}))

vi.mock('../repositories/CatalogRepository.js', () => ({
  CatalogRepository: vi.fn(function CatalogRepositoryMock() { return repository }),
}))

import { app } from '../app.js'

describe('catálogos generales de lectura', () => {
  beforeEach(() => {
    repository.listParties.mockReset().mockResolvedValue({ data: [], total: 0 })
    repository.listSources.mockReset().mockResolvedValue({ data: [], total: 0 })
  })

  it('lista partidos vacíos con paginación predeterminada', async () => {
    const response = await request(app).get('/api/parties')
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    })
    expect(repository.listParties).toHaveBeenCalledWith({
      page: 1, limit: 20, sortBy: 'nombre', sortOrder: 'asc',
    }, 0)
  })

  it('valida filtros, actividad, ordenamiento permitido y offset de partidos', async () => {
    repository.listParties.mockResolvedValue({ data: [{ id: 8, name: 'Partido' }], total: 23 })
    const response = await request(app).get(
      '/api/parties?search=Partido&estado_registro=INSCRITO&activo=false&page=2&limit=5&sortBy=siglas&sortOrder=desc',
    )
    expect(response.status).toBe(200)
    expect(response.body.pagination).toEqual({ page: 2, limit: 5, total: 23, totalPages: 5 })
    expect(repository.listParties).toHaveBeenCalledWith({
      search: 'Partido',
      estado_registro: 'INSCRITO',
      activo: false,
      page: 2,
      limit: 5,
      sortBy: 'siglas',
      sortOrder: 'desc',
    }, 5)
  })

  it('valida los filtros de fuentes y calcula su paginación', async () => {
    repository.listSources.mockResolvedValue({ data: [], total: 21 })
    const response = await request(app).get(
      '/api/sources?search=plan&naturaleza=OFICIAL&tipo_documento=PLAN_GOBIERNO&entidad_emisora=JNE&estado_verificacion=VERIFICADA&page=2&limit=10&sortBy=fecha_publicacion&sortOrder=desc',
    )
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: [],
      pagination: { page: 2, limit: 10, total: 21, totalPages: 3 },
    })
    expect(repository.listSources).toHaveBeenCalledWith({
      search: 'plan',
      naturaleza: 'OFICIAL',
      tipo_documento: 'PLAN_GOBIERNO',
      entidad_emisora: 'JNE',
      estado_verificacion: 'VERIFICADA',
      page: 2,
      limit: 10,
      sortBy: 'fecha_publicacion',
      sortOrder: 'desc',
    }, 10)
  })

  it('rechaza filtros desconocidos, ENUM inválidos y valores fuera de rango', async () => {
    for (const path of [
      '/api/parties?estado_registro=APROBADO',
      '/api/parties?activo=maybe',
      '/api/parties?sortBy=nombre%20DESC',
      '/api/parties?limit=101',
      '/api/parties?unknown=value',
      '/api/sources?naturaleza=INTERNA',
      '/api/sources?tipo_documento=ARCHIVO',
      '/api/sources?estado_verificacion=INVALIDA',
      '/api/sources?sortBy=ruta_archivo',
      '/api/sources?page=0',
      '/api/sources?entidad_emisora=',
      '/api/sources?unknown=value',
    ]) {
      expect((await request(app).get(path)).status, path).toBe(400)
    }
    expect(repository.listParties).not.toHaveBeenCalled()
    expect(repository.listSources).not.toHaveBeenCalled()
  })

  it('responde con error controlado cuando falla la conexión de lectura', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      repository.listSources.mockRejectedValueOnce({ code: 'ECONNREFUSED' })
      const response = await request(app).get('/api/sources')
      expect(response.status).toBe(503)
      expect(response.body.error.code).toBe('DATABASE_UNAVAILABLE')
    } finally {
      log.mockRestore()
    }
  })
})
