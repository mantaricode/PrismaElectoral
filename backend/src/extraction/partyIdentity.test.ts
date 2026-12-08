import { describe, expect, it } from 'vitest'
import { validatePlanPartyIdentity, type KnownParty } from './partyIdentity.js'
import type { ExtractedPage } from './pdfText.js'

const peruLibreId = 'partido:peru-libre'
const knownParties: KnownParty[] = [
  { externalId: 'partido:sicreo', nombre_oficial: 'Partido Político SíCreo' },
]

function page(pageNumber: number, text: string): ExtractedPage {
  return {
    page: pageNumber,
    text,
    characterCount: text.length,
    possibleScan: false,
  }
}

describe('identificación del partido del plan', () => {
  it('encuentra el nombre ignorando mayúsculas y tildes y conserva páginas/contexto', () => {
    const evidence = validatePlanPartyIdentity(
      [page(2, 'Partido Político Nacional PERÚ LIBRE presenta su plan.')],
      peruLibreId,
      knownParties,
      false,
    )

    expect(evidence.estado).toBe('identificado_textualmente')
    expect(evidence.menciones).toHaveLength(1)
    expect(evidence.menciones[0]).toMatchObject({
      pagina: 2,
      contexto: expect.stringContaining('partido politico nacional peru libre'),
    })
  })

  it('acepta la ausencia textual solo con --confirm-party', () => {
    expect(validatePlanPartyIdentity(
      [page(1, 'Carátula sin nombre legible.')],
      peruLibreId,
      knownParties,
      true,
    )).toMatchObject({
      estado: 'identificado_por_el_usuario',
      nota: 'identificado por el usuario; sin mención textual del partido',
      menciones: [],
    })
  })

  it('detiene la ausencia textual si no se pasó --confirm-party', () => {
    expect(() => validatePlanPartyIdentity(
      [page(1, 'Carátula sin nombre legible.')],
      peruLibreId,
      knownParties,
      false,
    )).toThrow('--confirm-party')
  })

  it('detiene la extracción si detecta otro partido conocido en el documento', () => {
    expect(() => validatePlanPartyIdentity(
      [page(2, 'El Partido Político SíCreo presenta su propuesta.')],
      peruLibreId,
      knownParties,
      true,
    )).toThrow('otro partido distinto: Partido Político SíCreo en página 2')
  })
})
