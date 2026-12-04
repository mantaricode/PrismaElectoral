import { describe, expect, it } from 'vitest'
import {
  areDuplicatePlanProposals,
  deduplicatePlanProposals,
  type ReconciliationCandidate,
} from './planReconciliation.js'

type Proposal = {
  externalId: string
  titulo_corto: string
  cita_textual: string
  pagina_pdf_inicio: number
}

function candidate(
  externalId: string,
  overrides: Partial<Proposal> & Partial<Pick<ReconciliationCandidate<Proposal>, 'verified' | 'origin'>> = {},
): ReconciliationCandidate<Proposal> {
  return {
    proposal: {
      externalId,
      titulo_corto: 'Prevención integral de la violencia',
      cita_textual: 'El plan establece una estrategia integral de prevención de la violencia mediante acciones comunitarias y educativas.',
      pagina_pdf_inicio: 12,
      ...overrides,
    },
    verified: overrides.verified ?? false,
    origin: overrides.origin ?? 'v2',
  }
}

describe('reconciliación de propuestas', () => {
  it('identifica duplicados por título normalizado o cita casi idéntica en la misma página', () => {
    expect(areDuplicatePlanProposals(
      candidate('v1').proposal,
      candidate('v2', { titulo_corto: 'Prevención integral de la violencia.' }).proposal,
    )).toBe(true)
    expect(areDuplicatePlanProposals(
      candidate('v1').proposal,
      candidate('v2', {
        titulo_corto: 'Otro título',
        cita_textual: 'El plan establece una estrategia integral de prevención de la violencia mediante acciones comunitarias y educativas. Además.',
      }).proposal,
    )).toBe(true)
  })

  it('conserva propuestas distintas aunque compartan página', () => {
    expect(areDuplicatePlanProposals(
      candidate('first').proposal,
      candidate('second', {
        titulo_corto: 'Mejorar infraestructura educativa',
        cita_textual: 'El plan propone reparar escuelas y ampliar la infraestructura educativa en todo el territorio nacional.',
      }).proposal,
    )).toBe(false)
  })

  it('prefiere primero la verificada y luego la cita más larga', () => {
    const candidates = [
      candidate('corpus', { origin: 'CORPUS', verified: false }),
      candidate('v1', { origin: 'v1', verified: true }),
      candidate('v3', {
        origin: 'v3',
        verified: true,
        cita_textual: 'El plan establece una estrategia integral de prevención de la violencia mediante acciones comunitarias y educativas. También considera la coordinación institucional.',
      }),
    ]

    const result = deduplicatePlanProposals(candidates)

    expect(result.winners.map(({ externalId }) => externalId)).toEqual(['v3'])
    expect(result.duplicates).toHaveLength(2)
    expect(result.duplicates.every(({ selected }) => selected.externalId === 'v3')).toBe(true)
  })

  it('mantiene la misma selección al reconciliar de nuevo un conjunto ya promovido', () => {
    const candidates = [
      candidate('corpus', { origin: 'CORPUS', verified: true }),
      candidate('v1', {
        origin: 'v1',
        verified: true,
        cita_textual: 'El plan establece una estrategia integral de prevención de la violencia mediante acciones comunitarias y educativas. Una ampliación.',
      }),
      candidate('v2', {
        origin: 'v2',
        verified: true,
        cita_textual: 'El plan establece una estrategia integral de prevención de la violencia mediante acciones comunitarias y educativas. Una ampliación con coordinación.',
      }),
    ]
    const first = deduplicatePlanProposals(candidates)
    const repeated = deduplicatePlanProposals([
      ...first.selectedCandidates,
      ...candidates,
    ])

    expect(repeated.winners.map(({ externalId }) => externalId)).toEqual(
      first.winners.map(({ externalId }) => externalId),
    )
  })
})
