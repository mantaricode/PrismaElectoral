import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const repository = vi.hoisted(() => ({
  list: vi.fn(),
  listPresidential: vi.fn(),
  findPresidentialById: vi.fn(),
  findById: vi.fn(),
  getPlans: vi.fn(),
  getCandidateEvidence: vi.fn(),
  getCandidateSources: vi.fn(),
  getPartyEvidence: vi.fn(),
  getPartySources: vi.fn(),
  getProposals: vi.fn(),
  getAntecedents: vi.fn(),
  getConflicts: vi.fn(),
  getTopics: vi.fn(),
  getSource: vi.fn(),
  getParty: vi.fn(),
}))

vi.mock('../repositories/CandidateRepository.js', () => ({
  CandidateRepository: vi.fn(function CandidateRepositoryMock() { return repository }),
}))

import { app } from '../app.js'

const candidacy = {
  id: 21,
  personId: 7,
  fullName: 'Persona candidata',
  biography: null,
  photoUrl: null,
  cargoPostulado: 'Presidencia',
  estadoInscripcion: 'INSCRITA',
  election: { id: 5, name: 'Elecciones nacionales' },
  party: { id: 3, name: 'Partido de prueba', description: null, sources: [] },
}

describe('endpoints GET de lectura', () => {
  beforeEach(() => {
    for (const mock of Object.values(repository)) mock.mockReset()
    repository.list.mockResolvedValue([])
    repository.listPresidential.mockResolvedValue([])
    repository.findById.mockResolvedValue(null)
    repository.getPlans.mockResolvedValue([])
    repository.getCandidateEvidence.mockResolvedValue([])
    repository.getCandidateSources.mockResolvedValue([])
    repository.getPartyEvidence.mockResolvedValue([])
    repository.getPartySources.mockResolvedValue([])
    repository.getProposals.mockResolvedValue([])
    repository.getAntecedents.mockResolvedValue([])
    repository.getConflicts.mockResolvedValue([])
    repository.getTopics.mockResolvedValue([])
    repository.getSource.mockResolvedValue(null)
    repository.getParty.mockResolvedValue(null)
  })

  it('responde con arrays vacíos en listados y transmite la búsqueda', async () => {
    const emptyCandidates = await request(app).get('/api/candidates')
    expect(emptyCandidates.status).toBe(200)
    expect(emptyCandidates.body).toEqual([])

    await request(app).get('/api/candidates?search=Persona')
    expect(repository.list).toHaveBeenLastCalledWith('Persona')

    const emptyTopics = await request(app).get('/api/topics')
    expect(emptyTopics.status).toBe(200)
    expect(emptyTopics.body).toEqual([])
  })

  it('rechaza filtros desconocidos y valores inválidos en vez de ignorarlos', async () => {
    const unsupportedPagination = await request(app).get('/api/candidates?page=999')
    expect(unsupportedPagination.status).toBe(400)
    expect(unsupportedPagination.body.error.code).toBe('VALIDATION_ERROR')

    const invalidSearch = await request(app).get('/api/candidates?search=a&search=b')
    expect(invalidSearch.status).toBe(400)

    repository.findById.mockResolvedValue(candidacy)
    const invalidTopic = await request(app).get('/api/candidates/21/proposals?topicId=not-a-number')
    expect(invalidTopic.status).toBe(400)
    expect(repository.getProposals).not.toHaveBeenCalled()
  })

  it('devuelve el detalle con ID de candidatura y distingue persona, elección, partido y cargo', async () => {
    repository.findById.mockResolvedValue(candidacy)
    const response = await request(app).get('/api/candidates/21')

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      id: 21,
      personId: 7,
      fullName: 'Persona candidata',
      election: { id: 5, name: 'Elecciones nacionales' },
      party: { id: 3, name: 'Partido de prueba' },
      cargoPostulado: 'Presidencia',
      plans: [],
      proposals: [],
      antecedents: [],
      sources: [],
    })
    expect(repository.findById).toHaveBeenCalledWith(21)
    expect(repository.getProposals).toHaveBeenCalledWith([21])
  })

  it('mantiene vacíos los subrecursos de una candidatura existente', async () => {
    repository.findById.mockResolvedValue(candidacy)

    for (const path of [
      '/api/candidates/21/antecedents',
      '/api/candidates/21/plans',
      '/api/candidates/21/conflicts',
    ]) {
      const response = await request(app).get(path)
      expect(response.status).toBe(200)
      expect(response.body).toEqual([])
    }

    const proposals = await request(app).get('/api/candidates/21/proposals?topicId=9')
    expect(proposals.status).toBe(200)
    expect(proposals.body).toEqual([])
    expect(repository.getProposals).toHaveBeenCalledWith([21], [9])
  })

  it('resuelve partido y fuente individuales y responde 404 cuando no existen', async () => {
    const party = {
      id: 3, name: 'Partido de prueba', description: null, website: null, logoUrl: null,
      acronym: null, registrationStatus: 'INSCRITO', active: true,
    }
    repository.getParty.mockResolvedValue(party)
    repository.getPartySources.mockResolvedValue([])
    const partyResponse = await request(app).get('/api/parties/3')
    expect(partyResponse.status).toBe(200)
    expect(partyResponse.body).toMatchObject({ id: 3, name: 'Partido de prueba', sources: [] })

    const source = {
      id: 4, title: 'Documento', issuingOrganization: null, publishedAt: null, url: null,
      sourceType: 'INFORME', nature: 'OFICIAL', verificationStatus: 'VERIFICADA',
    }
    repository.getSource.mockResolvedValue(source)
    const sourceResponse = await request(app).get('/api/sources/4')
    expect(sourceResponse.status).toBe(200)
    expect(sourceResponse.body).toMatchObject(source)

    repository.getParty.mockResolvedValue(null)
    repository.getSource.mockResolvedValue(null)
    expect((await request(app).get('/api/parties/404')).status).toBe(404)
    expect((await request(app).get('/api/sources/404')).status).toBe(404)
  })

  it('distingue identificadores inexistentes de parámetros inválidos', async () => {
    repository.findById.mockResolvedValue(null)
    const missing = await request(app).get('/api/candidates/404')
    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('CANDIDATE_NOT_FOUND')

    for (const path of [
      '/api/candidates/not-an-id',
      '/api/candidates/not-an-id/antecedents',
      '/api/candidates/not-an-id/plans',
      '/api/candidates/not-an-id/proposals',
      '/api/candidates/not-an-id/conflicts',
      '/api/parties/not-an-id',
      '/api/sources/not-an-id',
    ]) {
      const response = await request(app).get(path)
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('VALIDATION_ERROR')
    }
  })

  it('traduce fallos de conexión y errores SQL a respuestas JSON controladas', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      repository.list.mockRejectedValueOnce({ code: 'ECONNREFUSED' })
      const disconnected = await request(app).get('/api/candidates')
      expect(disconnected.status).toBe(503)
      expect(disconnected.body.error.code).toBe('DATABASE_UNAVAILABLE')

      repository.list.mockRejectedValueOnce({ code: 'ER_BAD_FIELD_ERROR' })
      const sqlFailure = await request(app).get('/api/candidates')
      expect(sqlFailure.status).toBe(500)
      expect(sqlFailure.body.error.code).toBe('INTERNAL_ERROR')
    } finally {
      log.mockRestore()
    }
  })
})
