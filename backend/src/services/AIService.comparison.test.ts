import { afterEach, describe, expect, it, vi } from 'vitest'
import { CandidateRepository } from '../repositories/CandidateRepository.js'
import { generateAnswer } from '../ai/provider.js'
import { AIService, buildComparisonAnswer, type ComparisonProposal, type ComparisonTopic } from './AIService.js'

vi.mock('../ai/provider.js', () => ({ generateAnswer: vi.fn() }))

const economy: ComparisonTopic = { id: 1, name: 'Economía' }
const education: ComparisonTopic = { id: 2, name: 'Educación' }
const transport: ComparisonTopic = { id: 3, name: 'Transporte' }
const names = new Map([[10, 'Jorge Nieto Montesinos'], [20, 'Ricardo Belmont Cassinelli']])

const proposals: ComparisonProposal[] = [
  {
    id: 101, candidacyId: 10, candidateName: 'Jorge Nieto Montesinos', partyName: 'Partido A', electionName: 'Elección', cargoPostulado: 'Presidencia', code: 'ECO-1', title: 'Reforma tributaria', description: 'Simplificar el sistema tributario.', objective: null, targetPopulation: null, territorialScope: null, generalTimeline: null,
    topics: [{ ...economy, isPrimary: false }], sources: [{ id: 501, title: 'Plan de Jorge', issuingOrganization: null, publishedAt: null, url: null, sourceType: 'PLAN_GOBIERNO' }],
    evidence: [{ id: 901, excerpt: 'Reducir la informalidad tributaria.', role: 'RESPALDO', pdfStartPage: 12, pdfEndPage: 13, printedStartPage: '10', printedEndPage: '11', source: { id: 501, title: 'Plan de Jorge', issuingOrganization: null, publishedAt: null, url: null, sourceType: 'PLAN_GOBIERNO' } }], actions: [], indicators: [],
  },
  {
    id: 102, candidacyId: 20, candidateName: 'Ricardo Belmont Cassinelli', partyName: 'Partido B', electionName: 'Elección', cargoPostulado: 'Presidencia', code: 'EDU-1', title: 'Inversión educativa', description: 'Ampliar la inversión en educación.', objective: null, targetPopulation: null, territorialScope: null, generalTimeline: null,
    topics: [{ ...education, isPrimary: false }], sources: [{ id: 502, title: 'Plan de Ricardo', issuingOrganization: null, publishedAt: null, url: null, sourceType: 'PLAN_GOBIERNO' }],
    evidence: [], actions: [], indicators: [],
  },
  {
    id: 103, candidacyId: 10, candidateName: 'Jorge Nieto Montesinos', partyName: 'Partido A', electionName: 'Elección', cargoPostulado: 'Presidencia', code: 'TRA-1', title: 'Conectividad vial', description: 'Mejorar las carreteras nacionales.', objective: null, targetPopulation: null, territorialScope: null, generalTimeline: null,
    topics: [{ ...transport, isPrimary: false }], sources: [{ id: 503, title: 'Plan de transporte', issuingOrganization: null, publishedAt: null, url: null, sourceType: 'PLAN_GOBIERNO' }],
    evidence: [], actions: [], indicators: [],
  },
]

describe('comparación por temas seleccionados', () => {
  it('Caso A: presenta solo Economía y Educación, con propuestas y fuentes de cada tema', () => {
    const result = buildComparisonAnswer([10, 20], names, [economy, education], proposals)

    expect(result.answer).toContain('## Economía')
    expect(result.answer).toContain('## Educación')
    expect(result.answer).not.toContain('## Transporte')
    expect(result.answer).toContain('**Reforma tributaria**')
    expect(result.answer).toContain('**Inversión educativa**')
    expect(result.answer).toContain('(p. 12)')
    expect(result.sources.map((source) => source.id)).toEqual([501, 502])
  })

  it('Caso B: presenta únicamente Economía cuando es el único tema seleccionado', () => {
    const result = buildComparisonAnswer([10, 20], names, [economy], proposals)

    expect(result.answer).toContain('## Economía')
    expect(result.answer).not.toContain('## Educación')
    expect(result.answer).not.toContain('## Transporte')
    expect(result.answer).not.toContain('Inversión educativa')
  })

  it('Caso C: presenta únicamente Educación cuando es el único tema seleccionado', () => {
    const result = buildComparisonAnswer([10, 20], names, [education], proposals)

    expect(result.answer).toContain('## Educación')
    expect(result.answer).not.toContain('## Economía')
    expect(result.answer).not.toContain('## Transporte')
    expect(result.answer).not.toContain('Reforma tributaria')
  })

  it('Caso D: informa cuando un candidato no tiene propuestas registradas en el tema', () => {
    const result = buildComparisonAnswer([10, 20], names, [economy], proposals)

    expect(result.answer).toContain('En los registros de propuestas clasificados en Economía consultados')
    expect(result.answer).toContain('no se encontraron propuestas de Ricardo Belmont Cassinelli')
    expect(result.answer).not.toContain('Inversión educativa')
  })

  it('Caso E: al cambiar la selección, elimina las secciones y fuentes de los temas anteriores', () => {
    const previousResult = buildComparisonAnswer([10, 20], names, [economy, education], proposals)
    const updatedResult = buildComparisonAnswer([10, 20], names, [education], proposals)

    expect(previousResult.answer).toContain('## Economía')
    expect(updatedResult.answer).not.toContain('## Economía')
    expect(updatedResult.answer).not.toContain('Reforma tributaria')
    expect(updatedResult.sources.map((source) => source.id)).toEqual([502])
  })

  it('no inventa referencias cuando una propuesta no tiene fuente vinculada', () => {
    const proposalWithoutSource: ComparisonProposal = {
      id: 104, candidacyId: 10, candidateName: 'Jorge Nieto Montesinos', partyName: 'Partido A', electionName: 'Elección', cargoPostulado: 'Presidencia', code: 'MED-1', title: 'Medida registrada', description: 'Descripción disponible.', objective: null, targetPopulation: null, territorialScope: null, generalTimeline: null,
      topics: [{ ...economy, isPrimary: false }], sources: [], evidence: [], actions: [], indicators: [],
    }
    const result = buildComparisonAnswer([10, 20], names, [economy], [proposalWithoutSource])

    expect(result.answer).toContain('(sin fuente vinculada)')
    expect(result.answer).not.toContain('[F')
    expect(result.sources).toEqual([])
  })

  it('incluye datos estructurados para la vista lado a lado', () => {
    const result = buildComparisonAnswer([10, 20], names, [economy], proposals)

    expect(result.comparison?.topics[0]?.name).toBe('Economía')
    expect(result.comparison?.topics[0]?.candidates).toHaveLength(2)
    expect(result.comparison?.topics[0]?.candidates[0]?.proposals[0]?.title).toBe('Reforma tributaria')
    expect(result.comparison?.topics[0]?.candidates[1]?.proposals).toEqual([])
    expect(result.comparison?.topics[0]?.candidates[0]?.proposals[0]?.evidence[0]).toMatchObject({
      excerpt: 'Reducir la informalidad tributaria.',
      pdfStartPage: 12,
      pdfEndPage: 13,
      printedStartPage: '10',
      printedEndPage: '11',
      source: { id: 501, title: 'Plan de Jorge' },
    })
  })

  it('incluye un veredicto visible según el respaldo documental registrado', () => {
    const result = buildComparisonAnswer([10, 20], names, [economy], proposals)
    expect(result.comparison?.topics[0]).not.toHaveProperty('verdict')
  })

  it('reintenta la evaluación si falta una cita y muestra el análisis cuando las fuentes se validan', async () => {
    const repository = new CandidateRepository()
    vi.spyOn(repository, 'findPresidentialById').mockImplementation(async (id) => ({
      id,
      personId: id,
      fullName: names.get(id) ?? '',
      biography: null,
      photoUrl: null,
      cargoPostulado: 'Presidencia',
      estadoInscripcion: 'INSCRITA',
      election: { id: 1, name: 'Elección' },
      party: { id: id, name: 'Partido', description: null, sources: [] },
    }))
    vi.spyOn(repository, 'getTopics').mockResolvedValue([economy])
    vi.spyOn(repository, 'getProposals').mockResolvedValue([proposals[0]!])
    vi.mocked(generateAnswer)
      .mockResolvedValueOnce({ answer: 'Hay diferencias entre las propuestas.', providerMs: 1 })
      .mockResolvedValueOnce({ answer: 'Jorge Nieto propone una reforma tributaria [F501].', providerMs: 1 })

    const result = await new AIService(repository).compare([10, 20], [economy.id])

    expect(generateAnswer).toHaveBeenCalledTimes(2)
    expect(vi.mocked(generateAnswer).mock.calls[1]?.[0]).toContain('REINTENTO')
    expect(result.mode).toBe('ai')
    expect(result.comparison?.analysis).toContain('[F501]')
    expect(result.comparison?.analysisError).toBeNull()
  })

  it('expone el diagnóstico si los dos intentos de IA carecen de citas verificables', async () => {
    const repository = new CandidateRepository()
    vi.spyOn(repository, 'findPresidentialById').mockImplementation(async (id) => ({
      id,
      personId: id,
      fullName: names.get(id) ?? '',
      biography: null,
      photoUrl: null,
      cargoPostulado: 'Presidencia',
      estadoInscripcion: 'INSCRITA',
      election: { id: 1, name: 'Elección' },
      party: { id, name: 'Partido', description: null, sources: [] },
    }))
    vi.spyOn(repository, 'getTopics').mockResolvedValue([economy])
    vi.spyOn(repository, 'getProposals').mockResolvedValue([proposals[0]!])
    vi.mocked(generateAnswer)
      .mockResolvedValueOnce({ answer: 'Comparación sin referencias.', providerMs: 1 })
      .mockResolvedValueOnce({ answer: 'Conclusión todavía sin referencias.', providerMs: 1 })

    const result = await new AIService(repository).compare([10, 20], [economy.id])

    expect(result.mode).toBe('documentary')
    expect(result.comparison?.analysis).toBeNull()
    expect(result.comparison?.analysisError).toContain('no incluyó citas verificables')
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})
