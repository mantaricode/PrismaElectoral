import { describe, expect, it } from 'vitest'
import {
  cleanWikipediaReferenceMarkers,
  citationAppearsOnPage,
} from './pdfText.js'

describe('limpieza de marcadores de referencia de Wikipedia', () => {
  it('elimina referencias entre corchetes, notas y superíndices, y normaliza espacios', () => {
    expect(cleanWikipediaReferenceMarkers(
      'Partido [1] SíCreo[2] \n Ideología⁴ Neoliberalismo[nota 1]',
    )).toBe('Partido SíCreo Ideología Neoliberalismo')
  })

  it('elimina números de referencia separados entre etiquetas ideológicas', () => {
    expect(cleanWikipediaReferenceMarkers(
      'Ideología Antineoliberalismo 2 Conservadurismo 3 Mariateguismo 4 5 Antifujimorismo Posición centro',
    )).toBe('Ideología Antineoliberalismo Conservadurismo Mariateguismo Antifujimorismo Posición centro')
  })

  it('elimina referencias entre frases y conserva los años', () => {
    expect(cleanWikipediaReferenceMarkers(
      'La cita termina. 1 3 La siguiente frase conserva el año 2022. La fundación fue en 2022.',
    )).toBe('La cita termina. La siguiente frase conserva el año 2022. La fundación fue en 2022.')
  })

  it('compara citas ignorando los marcadores de referencia', () => {
    expect(citationAppearsOnPage(
      'Neoliberalismo Conservadurismo',
      'Ideología Neoliberalismo[1] Conservadurismo²',
    )).toBe(true)
  })
})
