import { describe, expect, it } from 'vitest'
import { findPlanPeriod } from './planPeriod.js'

function page(pageNumber: number, text: string) {
  return { page: pageNumber, text, characterCount: text.length, possibleScan: false }
}

describe('detección local del periodo del plan', () => {
  it.each([
    ['2026-2031', '2026-2031'],
    ['2026 – 2031', '2026-2031'],
    ['2026—2031', '2026-2031'],
    ['2026 al 2031', '2026-2031'],
    ['2026 a 2031', '2026-2031'],
  ])('normaliza el rango explícito %s como %s', (range, normalized) => {
    const evidence = findPlanPeriod([page(12, `Metas\u00a0(${range}) de gobierno`)])

    expect(evidence).toMatchObject({
      periodo: normalized,
      pagina: 12,
      regla: 'rango_explicito',
      periodoNoExplicito: false,
    })
  })

  it('usa solo 2026 cuando no hay rango y la carátula lo acredita', () => {
    const evidence = findPlanPeriod([
      page(1, 'ELECCIONES\nGENERALES\u00a02026'),
      page(2, 'Contenido del plan.'),
    ])

    expect(evidence).toMatchObject({
      periodo: '2026',
      pagina: 1,
      regla: 'periodo_no_explicito',
      periodoNoExplicito: true,
    })
  })

  it('conserva un rango explícito distinto de 2026-2031', () => {
    expect(findPlanPeriod([
      page(8, 'El periodo del plan de gobierno es 2026-2030.'),
    ])).toMatchObject({
      periodo: '2026-2030',
      regla: 'rango_explicito',
      conflicto: false,
    })
  })

  it('elige el rango explícito más frecuente y registra los demás', () => {
    const evidence = findPlanPeriod([
      page(1, 'El plan de gobierno comprende 2026-2030.'),
      page(2, 'Vigencia del plan: 2026-2030.'),
      page(3, 'El plan de gobierno comprende 2026-2031.'),
    ])

    expect(evidence).toMatchObject({
      periodo: '2026-2030',
      conflicto: true,
      rangosEnConflicto: [
        { periodo: '2026-2030', frecuencia: 2, paginas: [1, 2] },
        { periodo: '2026-2031', frecuencia: 1, paginas: [3] },
      ],
    })
  })

  it('solo considera rangos que empiezan en 2026 y conserva el contexto elegido', () => {
    const evidence = findPlanPeriod([
      page(4, 'El periodo anterior fue 2023-2026, según el plan.'),
      page(12, 'Las propuestas del plan de gobierno corresponden al periodo 2026-2031.'),
      page(18, 'Vigencia del plan: 2026-2031.'),
    ])

    expect(evidence).toMatchObject({
      periodo: '2026-2031',
      pagina: 12,
      regla: 'rango_explicito',
      periodoNoExplicito: false,
      cita: expect.stringContaining('propuestas del plan de gobierno corresponden al periodo 2026-2031'),
      conflicto: false,
      rangosEnConflicto: [
        { periodo: '2026-2031', frecuencia: 2, paginas: [12, 18] },
      ],
      otrasReferenciasDeRango: [
        { pagina: 4, periodo: '2023-2026' },
      ],
    })
  })

  it('usa 2026 como periodo no explícito si ningún rango comienza en 2026', () => {
    const evidence = findPlanPeriod([
      page(1, 'ELECCIONES GENERALES 2026.'),
      page(4, 'El periodo anterior comprende 2023-2026.'),
    ])

    expect(evidence).toMatchObject({
      periodo: '2026',
      pagina: 1,
      regla: 'periodo_no_explicito',
      periodoNoExplicito: true,
      otrasReferenciasDeRango: [
        { pagina: 4, periodo: '2023-2026' },
      ],
    })
  })

  it('no confunde el rango del Marco Macroeconómico con el periodo del plan', () => {
    const evidence = findPlanPeriod([
      page(3, 'El Marco Macroeconómico Multianual 2026-2029.'),
      page(12, 'Para las principales propuestas de gobierno para el período 2026-2031.'),
    ])

    expect(evidence).toMatchObject({
      periodo: '2026-2031',
      pagina: 12,
      regla: 'rango_explicito',
      conflicto: true,
      otrasReferenciasDeRango: [{
        pagina: 3,
        periodo: '2026-2029',
      }],
    })
  })

  it('usa 2026 como respaldo aunque no exista evidencia de carátula', () => {
    expect(findPlanPeriod([page(2, 'Contenido del plan.')])).toMatchObject({
      periodo: '2026',
      pagina: null,
      cita: null,
      regla: 'periodo_no_explicito',
      periodoNoExplicito: true,
    })
  })
})
