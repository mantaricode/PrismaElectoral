import { describe, expect, it } from 'vitest'
import {
  evaluatePlanQualityGate,
  estimateBatchCallBudget,
  inspectBatchPartyIdentity,
  maxPlanCallLimit,
  matchPlanParty,
  orderSelectedBatchPlans,
  remainingPlanCallLimit,
} from './planBatch.js'
import { markPageText } from './pdfText.js'

const parties = [
  { externalId: 'partido:sicreo', nombre_oficial: 'Partido Político SíCreo' },
  { externalId: 'partido:peru-libre', nombre_oficial: 'Partido Político Nacional Perú Libre' },
  { externalId: 'partido:partido-civico-obras', nombre_oficial: 'Partido Cívico Obras' },
  { externalId: 'partido:partido-democrata-verde', nombre_oficial: 'Partido Demócrata Verde' },
]

describe('helpers de lote de planes', () => {
  it('limita llamadas por plan a max(40, 2 × bloques)', () => {
    expect(maxPlanCallLimit(10)).toBe(40)
    expect(maxPlanCallLimit(26)).toBe(52)
    expect(remainingPlanCallLimit(21, 15)).toBe(27)
    expect(remainingPlanCallLimit(21, 50)).toBe(0)
  })

  it('estima llamadas esperadas y el peor caso con tasas observadas, sin reservar topes', () => {
    expect(estimateBatchCallBudget(6, [
      { blocks: 10, calls: 10 },
      { blocks: 2, calls: 3 },
    ], 1)).toEqual({
      observedRuns: 2,
      observedBlocks: 12,
      observedCalls: 13,
      averageCallsPerBlock: 13 / 12,
      maximumObservedCallsPerBlock: 1.5,
      expectedCalls: 6.5,
      worstCaseCalls: 9,
      expectedExceedsRemaining: true,
    })
  })

  it('no bloquea el presupuesto si no hay historial observado', () => {
    expect(estimateBatchCallBudget(3, [], 0)).toMatchObject({
      averageCallsPerBlock: null,
      maximumObservedCallsPerBlock: null,
      expectedCalls: null,
      worstCaseCalls: null,
      expectedExceedsRemaining: false,
    })
  })

  it('rechaza métricas observadas mal formadas en vez de descartarlas', () => {
    expect(() => estimateBatchCallBudget(1, [
      { blocks: 0, calls: 1 },
    ], 1)).toThrow('Cada ejecución observada debe tener un número positivo de bloques.')
  })

  it('respeta el orden autorizado del lote', () => {
    const plans = [
      { partyId: 'partido:ahora-nacion', blocks: 26 },
      { partyId: 'partido:apra', blocks: 21 },
      { partyId: 'partido:salvemos-al-peru', blocks: 21 },
    ]

    expect(orderSelectedBatchPlans(plans, [
      'partido:apra',
      'partido:salvemos-al-peru',
      'partido:ahora-nacion',
    ]).map(({ partyId }) => partyId)).toEqual([
      'partido:apra',
      'partido:salvemos-al-peru',
      'partido:ahora-nacion',
    ])
  })

  it('mapea nombres normalizados con tildes y separadores diferentes', () => {
    expect(matchPlanParty('Plan de Gobierno - Si Creo.pdf', parties).map(({ party }) => party.externalId))
      .toEqual(['partido:sicreo'])
    expect(matchPlanParty('Plan de Gobierno - OBRAS.pdf', parties).map(({ party }) => party.externalId))
      .toEqual(['partido:partido-civico-obras'])
    expect(matchPlanParty('Plan de Gobierno - Democrata Verde.pdf', parties).map(({ party }) => party.externalId))
      .toEqual(['partido:partido-democrata-verde'])
  })

  it('busca identidad en el texto del plan y no cuenta la carátula', () => {
    const pages = [
      markPageText('Plan de Gobierno Partido Perú Libre', 1),
      markPageText(`Contenido de Perú Libre. ${'Plan presentado por Partido Perú Libre. '.repeat(2)}`, 2),
      markPageText('Sección de propuestas para el país.', 3),
    ]
    expect(inspectBatchPartyIdentity(pages, 'partido:peru-libre', parties)).toMatchObject({
      targetMentions: 3,
      accepted: true,
    })
    expect(inspectBatchPartyIdentity(
      [pages[0]!, markPageText('Contenido sin el nombre asignado.', 2)],
      'partido:peru-libre',
      parties,
    )).toMatchObject({ targetMentions: 0, accepted: false })
  })

  it('reconoce el nombre corto registrado antes del descriptor partidario', () => {
    const extendedParties = [
      ...parties,
      {
        externalId: 'partido:primero-la-gente',
        nombre_oficial: 'Primero La Gente - Comunidad, Ecología, Libertad y Progreso',
      },
    ]
    const inspection = inspectBatchPartyIdentity(
      [
        markPageText('Primero La Gente', 1),
        markPageText('Primero la Gente presenta sus propuestas para el país.', 2),
      ],
      'partido:primero-la-gente',
      extendedParties,
    )

    expect(inspection).toMatchObject({ targetMentions: 1, accepted: true })
  })

  it('no confunde la frase genérica “buen gobierno” con otro partido', () => {
    const inspection = inspectBatchPartyIdentity(
      [
        markPageText('Carátula con logotipo.', 1),
        markPageText('Impulsar el buen gobierno de manera eficiente.', 2),
      ],
      'partido:renovacion-popular',
      [
        { externalId: 'partido:renovacion-popular', nombre_oficial: 'Renovación Popular' },
        { externalId: 'partido:partido-del-buen-gobierno', nombre_oficial: 'Partido del Buen Gobierno' },
      ],
    )

    expect(inspection.otherPartyMentions).toEqual([])
  })

  it('aplica las cuatro condiciones de calidad del plan', () => {
    const report = {
      cantidadPropuestasRechazadas: 2,
      propuestasExtraidas: 10,
      propuestasVerificadasAutomaticamente: 8,
      totalPaginas: 40,
      paginasSinTexto: 0,
      paginasSinPropuestasDetalle: [
        { estado: 'POSIBLE OMISIÓN' },
        { estado: 'SIN INDICIO' },
      ],
      periodoFuente: { periodo: '2026-2031' },
    }
    expect(evaluatePlanQualityGate(report).status).toBe('PASSED')
    expect(evaluatePlanQualityGate({
      ...report,
      propuestasVerificadasAutomaticamente: 7,
      periodoFuente: { periodo: null },
    }).failures).toEqual(['verifiedProposals', 'periodDetected'])
    expect(evaluatePlanQualityGate({
      ...report,
      cantidadPropuestasRechazadas: 4,
      paginasSinPropuestasDetalle: Array.from(
        { length: 11 },
        () => ({ estado: 'POSIBLE OMISIÓN' }),
      ),
    }).failures).toEqual(['rejectionRatio', 'possibleOmissionRatio'])
    expect(evaluatePlanQualityGate({
      ...report,
      paginasSinTexto: 1,
      paginasSinPropuestasDetalle: Array.from(
        { length: 9 },
        () => ({ estado: 'POSIBLE OMISIÓN' }),
      ),
      periodoFuente: { periodo: '2026', periodoNoExplicito: true },
    }).status).toBe('PASSED')
    expect(evaluatePlanQualityGate({
      ...report,
      paginasSinPropuestasDetalle: [{ estado: 'NO PROCESADA' }],
    }).checks.possibleOmissionRatio).toMatchObject({
      numerator: 1,
      possibleOmissionPages: 1,
    })
  })
})
