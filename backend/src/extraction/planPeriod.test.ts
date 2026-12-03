import { describe, expect, it } from 'vitest'
import { findPlanPeriod } from './planPeriod.js'

function page(pageNumber: number, text: string) {
  return { page: pageNumber, text, characterCount: text.length, possibleScan: false }
}

describe('detección local del periodo del plan', () => {
  it.each(['2026-2031', '2026 – 2031', '2026—2031', '2026 al 2031', '2026 a 2031'])(
    'detecta el rango explícito %s tras normalizar espacios',
    (range) => {
      const evidence = findPlanPeriod([page(12, `Metas\u00a0(${range}) de gobierno`)])

      expect(evidence).toMatchObject({
        periodo: '2026-2031',
        pagina: 12,
        regla: 'rango_explicito_2026_2031',
      })
    },
  )

  it('usa solo 2026 cuando no hay rango y la carátula lo acredita', () => {
    const evidence = findPlanPeriod([
      page(1, 'ELECCIONES\nGENERALES\u00a02026'),
      page(2, 'Contenido del plan.'),
    ])

    expect(evidence).toMatchObject({
      periodo: '2026',
      pagina: 1,
      regla: 'fallback_elecciones_generales_2026',
    })
  })

  it('no convierte un rango explícito incompatible en el fallback 2026', () => {
    expect(() => findPlanPeriod([
      page(1, 'ELECCIONES GENERALES 2026'),
      page(8, 'El periodo del plan de gobierno es 2026-2030.'),
    ])).toThrow('rangos explícitos distintos de 2026-2031')
  })

  it('no confunde el rango del Marco Macroeconómico con el periodo del plan', () => {
    const evidence = findPlanPeriod([
      page(3, 'El Marco Macroeconómico Multianual 2026-2029.'),
      page(12, 'Para las principales propuestas de gobierno para el período 2026-2031.'),
    ])

    expect(evidence).toMatchObject({
      periodo: '2026-2031',
      pagina: 12,
      regla: 'rango_explicito_2026_2031',
      otrasReferenciasDeRango: [{
        pagina: 3,
        periodo: '2026-2029',
      }],
    })
  })

  it('se detiene si no hay periodo explícito ni evidencia de carátula', () => {
    expect(() => findPlanPeriod([page(2, 'Contenido del plan.')]))
      .toThrow('No se encontró un rango explícito')
  })
})
