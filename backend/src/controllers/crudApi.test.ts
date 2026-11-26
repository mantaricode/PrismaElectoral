import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const state = vi.hoisted(() => ({
  token: 'test-admin-token-with-more-than-thirty-two-characters',
  service: {
    list: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    createAggregate: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}))

vi.mock('../config.js', () => ({
  config: { ADMIN_API_TOKEN: state.token, FRONTEND_URL: 'http://localhost:5173' },
  databaseConfigured: false,
}))

vi.mock('../services/CrudService.js', () => ({
  CrudService: vi.fn(function CrudServiceMock() { return state.service }),
}))

vi.mock('../repositories/CandidateRepository.js', () => ({
  CandidateRepository: vi.fn(function CandidateRepositoryMock() {
    return {
      getTopics: vi.fn().mockResolvedValue([]),
    }
  }),
}))

import { app } from '../app.js'
import { crudResources } from '../repositories/CrudResourceRegistry.js'
import { AppError } from '../errors.js'

describe('endpoints CRUD protegidos', () => {
  beforeEach(() => {
    for (const mock of Object.values(state.service)) mock.mockReset()
    state.service.list.mockImplementation((_resource, limit, offset) =>
      Promise.resolve({ data: [], total: 0, limit, offset }),
    )
    state.service.find.mockResolvedValue({ id: 1 })
    state.service.create.mockResolvedValue({ id: 1 })
    state.service.createAggregate.mockResolvedValue({ parent: { id: 1 }, children: [] })
    state.service.update.mockResolvedValue({ id: 1 })
    state.service.remove.mockResolvedValue(undefined)
  })

  it('exige un bearer token válido para las operaciones de escritura', async () => {
    const missing = await request(app).post('/api/elections').send({ nombre: 'Proceso electoral' })
    const wrong = await request(app)
      .post('/api/elections')
      .set('Authorization', 'Bearer invalid-token')
      .send({ nombre: 'Proceso electoral' })

    expect(missing.status).toBe(401)
    expect(wrong.status).toBe(401)
    expect(state.service.create).not.toHaveBeenCalled()
  })

  it('valida el body antes de crear y responde 201', async () => {
    const response = await request(app)
      .post('/api/elections')
      .set('Authorization', `Bearer ${state.token}`)
      .send({ nombre: 'Elecciones nacionales' })

    expect(response.status).toBe(201)
    expect(response.body).toEqual({ data: { id: 1 } })
    expect(state.service.create).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'elecciones' }),
      { nombre: 'Elecciones nacionales' },
    )

    const invalid = await request(app)
      .post('/api/proposals')
      .set('Authorization', `Bearer ${state.token}`)
      .send({ plan_id: 1, codigo: 'P-1', titulo: 'Propuesta', resumen: 'Resumen', candidato_id: 9 })
    expect(invalid.status).toBe(400)
    expect(state.service.create).toHaveBeenCalledTimes(1)
  })

  it('usa la ruta de personas para candidatos y preserva el POST de candidaturas separado', async () => {
    const response = await request(app)
      .post('/api/people')
      .set('Authorization', `Bearer ${state.token}`)
      .send({ nombre_completo: 'Persona candidata' })

    expect(response.status).toBe(201)
    expect(state.service.create).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'candidatos', path: '/people' }),
      { nombre_completo: 'Persona candidata' },
    )
  })

  it('acepta las claves compuestas de propuesta_tema y protege columnas generadas', async () => {
    const updated = await request(app)
      .put('/api/proposal-topics/12/4')
      .set('Authorization', `Bearer ${state.token}`)
      .send({ es_principal: true })

    expect(updated.status).toBe(200)
    expect(state.service.update).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'propuesta_tema' }),
      { propuesta_id: 12, tema_id: 4 },
      { es_principal: true },
    )

    const invalid = await request(app)
      .post('/api/candidate-evidence')
      .set('Authorization', `Bearer ${state.token}`)
      .send({
        candidato_id: 1,
        fuente_id: 2,
        dato_respaldado: 'biografía',
        extracto_literal: 'Extracto',
        unicidad_principal: 1,
      })
    expect(invalid.status).toBe(400)
  })

  it('devuelve 204 para DELETE y conserva la ruta de lectura histórica de temas', async () => {
    const deleted = await request(app)
      .delete('/api/people/7')
      .set('Authorization', `Bearer ${state.token}`)
    expect(deleted.status).toBe(204)

    const legacyTopics = await request(app).get('/api/topics')
    expect(legacyTopics.status).toBe(200)
    expect(legacyTopics.body).toEqual([])
    expect(state.service.list).not.toHaveBeenCalledWith(expect.objectContaining({ table: 'temas' }), 100, 0)
  })

  it('registra las rutas de creación para las 19 tablas y pagina las colecciones nuevas', async () => {
    expect(Object.keys(crudResources)).toHaveLength(19)

    for (const resource of Object.values(crudResources)) {
      const response = await request(app)
        .post(`/api${resource.path}`)
        .set('Authorization', `Bearer ${state.token}`)
        .send({})
      expect(response.status, resource.path).toBe(400)
    }
    expect(state.service.create).not.toHaveBeenCalled()

    const listing = await request(app).get('/api/elections?limit=20&offset=40')
    expect(listing.status).toBe(200)
    expect(listing.body).toEqual({ data: [], total: 0, limit: 20, offset: 40 })
    expect(state.service.list).toHaveBeenCalledWith(expect.objectContaining({ table: 'elecciones' }), 20, 40)

    const unsupported = await request(app).get('/api/elections?page=2')
    expect(unsupported.status).toBe(400)
  })

  it('crea propuesta y temas con un contrato compuesto validado', async () => {
    const response = await request(app)
      .post('/api/proposals/with-topics')
      .set('Authorization', `Bearer ${state.token}`)
      .send({
        proposal: { plan_id: 2, codigo: 'P-2', titulo: 'Propuesta', resumen: 'Resumen' },
        topics: [{ tema_id: 5, es_principal: true }],
      })

    expect(response.status).toBe(201)
    expect(state.service.createAggregate).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'propuestas' }),
      { plan_id: 2, codigo: 'P-2', titulo: 'Propuesta', resumen: 'Resumen' },
      expect.objectContaining({ table: 'propuesta_tema' }),
      [{ tema_id: 5, es_principal: true }],
      'propuesta_id',
    )
  })

  it('registra las otras altas compuestas con sus relaciones correctas', async () => {
    const cases = [
      {
        path: '/api/plans/with-sources',
        body: {
          plan: { eleccion_id: 1, partido_id: 2, titulo: 'Plan' },
          sources: [{ fuente_id: 3, es_fuente_principal: true }],
        },
        parentTable: 'planes_gobierno',
        childTable: 'plan_fuente',
        parentColumn: 'plan_id',
      },
      {
        path: '/api/antecedents/with-evidence',
        body: {
          antecedent: { candidato_id: 4, titulo: 'Antecedente', descripcion: 'Descripción' },
          evidences: [{ fuente_id: 3, extracto_literal: 'Extracto' }],
        },
        parentTable: 'antecedentes',
        childTable: 'antecedente_evidencia',
        parentColumn: 'antecedente_id',
      },
      {
        path: '/api/conflicts/with-sources',
        body: {
          conflict: { plan_id: 5, descripcion_conflicto: 'Discrepancia documental' },
          sources: [{ fuente_id: 3, papel_en_conflicto: 'CONTEXTUAL' }],
        },
        parentTable: 'conflictos_documentales',
        childTable: 'conflicto_fuente',
        parentColumn: 'conflicto_id',
      },
    ]

    for (const testCase of cases) {
      const response = await request(app)
        .post(testCase.path)
        .set('Authorization', `Bearer ${state.token}`)
        .send(testCase.body)
      expect(response.status, testCase.path).toBe(201)
      expect(state.service.createAggregate).toHaveBeenLastCalledWith(
        expect.objectContaining({ table: testCase.parentTable }),
        expect.any(Object),
        expect.objectContaining({ table: testCase.childTable }),
        expect.any(Array),
        testCase.parentColumn,
      )
    }
  })

  it('mapea claves duplicadas y restricciones referenciales a 409', async () => {
    state.service.create.mockRejectedValueOnce({ code: 'ER_DUP_ENTRY' })
    const duplicate = await request(app)
      .post('/api/elections')
      .set('Authorization', `Bearer ${state.token}`)
      .send({ nombre: 'Elecciones existentes' })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('DUPLICATE_RESOURCE')

    state.service.remove.mockRejectedValueOnce({ code: 'ER_ROW_IS_REFERENCED_2' })
    const restricted = await request(app)
      .delete('/api/elections/3')
      .set('Authorization', `Bearer ${state.token}`)
    expect(restricted.status).toBe(409)
    expect(restricted.body.error.code).toBe('DATABASE_CONSTRAINT')
  })

  it('responde 404 para un identificador de detalle inexistente', async () => {
    state.service.find.mockRejectedValueOnce(
      new AppError(404, 'RESOURCE_NOT_FOUND', 'No se encontró el recurso solicitado.'),
    )
    const response = await request(app).get('/api/elections/999')
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('RESOURCE_NOT_FOUND')
  })
})
