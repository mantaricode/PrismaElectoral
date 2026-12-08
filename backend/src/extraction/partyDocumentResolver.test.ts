import { describe, expect, it } from 'vitest'
import { matchPartyDocumentNames, selectPartyDocumentName } from './extractionSupport.js'

describe('resolución de PDF de partido por identificador', () => {
  it('normaliza separadores, mayúsculas y tildes antes de comparar exactamente', () => {
    expect(matchPartyDocumentNames(
      ['Partido - Perú Libre.pdf', 'notas.txt'],
      'partido:peru-libre',
      'partidos',
    )).toEqual(['Partido - Perú Libre.pdf'])
    expect(matchPartyDocumentNames(
      ['PARTIDO__SI-CREO.PDF'],
      'partido:sicreo',
      'partidos',
    )).toEqual(['PARTIDO__SI-CREO.PDF'])
    expect(matchPartyDocumentNames(
      ['Partido - SiCreo.pdf'],
      'partido:sicreo',
      'partidos',
    )).toEqual(['Partido - SiCreo.pdf'])
    expect(matchPartyDocumentNames(
      ['Partido - Peru Libre.pdf'],
      'partido:peru-libre',
      'partidos',
    )).toEqual(['Partido - Peru Libre.pdf'])
    expect(matchPartyDocumentNames(
      ['Peru Libre.pdf'],
      'partido:peru',
      'partidos',
    )).toEqual([])
  })

  it('reconoce el prefijo del PDF de plan', () => {
    expect(matchPartyDocumentNames(
      ['Plan de Gobierno - Perú Libre.pdf'],
      'partido:peru-libre',
      'planes',
    )).toEqual(['Plan de Gobierno - Perú Libre.pdf'])
  })

  it('falla y lista las opciones si no hay coincidencia', () => {
    expect(() => selectPartyDocumentName(
      ['Partido - Peru Libre.pdf', 'Partido - SiCreo.pdf'],
      'partido:otro',
      'partidos',
    )).toThrow('Opciones disponibles: Partido - Peru Libre.pdf, Partido - SiCreo.pdf')
  })

  it('falla y lista las coincidencias si el nombre es ambiguo', () => {
    expect(() => selectPartyDocumentName(
      ['Partido - Peru Libre.pdf', 'Partido--Peru-Libre.PDF'],
      'partido:peru-libre',
      'partidos',
    )).toThrow(
      'Hay más de un PDF coincidente para partido:peru-libre: Partido - Peru Libre.pdf, Partido--Peru-Libre.PDF.',
    )
  })
})
