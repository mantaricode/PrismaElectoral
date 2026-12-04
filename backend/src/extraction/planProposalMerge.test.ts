import { describe, expect, it } from 'vitest'
import { mergePlanProposals } from './planProposalMerge.js'

describe('fusión de propuestas regeneradas', () => {
  it('prefiere la versión regenerada y elimina citas duplicadas por página', () => {
    const regenerated = [{
      titulo_corto: 'Versión v3',
      pagina_pdf_inicio: 12,
      cita_textual: 'Cita literal con espacios normalizados.',
    }]
    const existing = [
      {
        titulo_corto: 'Versión anterior',
        pagina_pdf_inicio: 12,
        cita_textual: 'Cita literal   con espacios normalizados.',
      },
      {
        titulo_corto: 'Otra página',
        pagina_pdf_inicio: 13,
        cita_textual: 'Cita literal con espacios normalizados.',
      },
    ]

    const result = mergePlanProposals(regenerated, existing)

    expect(result.proposals.map(({ titulo_corto }) => titulo_corto)).toEqual([
      'Versión v3',
      'Otra página',
    ])
    expect(result.duplicatesRemoved).toBe(1)
  })
})
