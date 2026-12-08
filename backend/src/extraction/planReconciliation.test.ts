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
  plan_ref: string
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
      plan_ref: 'plan:partido-a:2026-2031',
      ...overrides,
    },
    verified: overrides.verified ?? false,
    origin: overrides.origin ?? 'v2',
  }
}

describe('reconciliación de propuestas', () => {
  it('fusiona propuestas con títulos normalizados iguales en la misma página y plan', () => {
    expect(areDuplicatePlanProposals(
      candidate('v1').proposal,
      candidate('v2', {
        titulo_corto: 'Prevención integral de la violencia.',
        cita_textual: 'El plan establece una medida diferente de prevención local.',
      }).proposal,
    )).toBe(true)
  })

  it('fusiona citas idénticas o una cita contenida en la otra y conserva la más larga', () => {
    expect(areDuplicatePlanProposals(
      candidate('v1').proposal,
      candidate('v2', {
        titulo_corto: 'Otro título',
        cita_textual: 'El plan establece una estrategia integral de prevención de la violencia mediante acciones comunitarias y educativas.',
      }).proposal,
    )).toBe(true)

    const contained = deduplicatePlanProposals([
      candidate('short', {
        titulo_corto: 'Cita corta',
        cita_textual: 'El plan propone reducir pobreza total.',
      }),
      candidate('long', {
        titulo_corto: 'Cita larga',
        cita_textual: 'El plan propone reducir pobreza total. Mediante servicios sociales y empleo formal.',
      }),
    ])
    expect(contained.winners.map(({ externalId }) => externalId)).toEqual(['long'])
  })

  it('mantiene pobreza total y pobreza extrema aunque sus citas sean muy parecidas', () => {
    const total = candidate('total', {
      titulo_corto: 'Reducir pobreza total',
      cita_textual: 'Reducir de manera sostenida la pobreza total, avanzando hacia niveles estructuralmente menores al 10 % al 2031.',
    })
    const extreme = candidate('extrema', {
      titulo_corto: 'Reducir pobreza extrema',
      cita_textual: 'Reducir la pobreza extrema a niveles residuales al 2030, priorizando hogares en situacion de mayor vulnerabilidad.',
    })

    expect(areDuplicatePlanProposals(total.proposal, extreme.proposal)).toBe(false)
    expect(deduplicatePlanProposals([total, extreme]).winners).toHaveLength(2)
  })

  it('no fusiona propuestas de páginas o planes diferentes', () => {
    const base = candidate('base').proposal
    expect(areDuplicatePlanProposals(base, candidate('other-page', {
      pagina_pdf_inicio: 13,
    }).proposal)).toBe(false)
    expect(areDuplicatePlanProposals(base, candidate('other-plan', {
      plan_ref: 'plan:partido-b:2026-2031',
    }).proposal)).toBe(false)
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
