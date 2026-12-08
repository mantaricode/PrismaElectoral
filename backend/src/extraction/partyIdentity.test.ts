import { describe, expect, it } from 'vitest'
import {
  inspectPartyIdentity,
  validatePlanPartyIdentity,
  type KnownParty,
} from './partyIdentity.js'
import type { ExtractedPage } from './pdfText.js'

const peruLibreId = 'partido:peru-libre'
const knownParties: KnownParty[] = [
  { externalId: peruLibreId, nombre_oficial: 'Partido Político Nacional Perú Libre' },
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
  it('inspecciona menciones objetivo y de otros partidos con página y contexto', () => {
    const inspection = inspectPartyIdentity(
      [
        page(1, 'Partido Político Nacional Perú Libre presenta el documento.'),
        page(4, 'El Partido Político SíCreo presenta otra propuesta.'),
      ],
      peruLibreId,
      knownParties,
    )

    expect(inspection.nombreObjetivo).toBe('Partido Político Nacional Perú Libre')
    expect(inspection.mencionesObjetivo[0]).toMatchObject({
      pagina: 1,
      contexto: expect.stringContaining('peru libre'),
    })
    expect(inspection.mencionesOtrosPartidos[0]).toMatchObject({
      externalId: 'partido:sicreo',
      nombre: 'Partido Político SíCreo',
      pagina: 4,
      contexto: expect.stringContaining('sicreo'),
    })
  })

  it('deja la lista vacía cuando no encuentra el nombre objetivo', () => {
    expect(inspectPartyIdentity(
      [page(1, 'Documento institucional.')],
      peruLibreId,
      knownParties,
    ).mencionesObjetivo).toEqual([])
  })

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
