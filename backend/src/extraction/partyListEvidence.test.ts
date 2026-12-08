import { describe, expect, it } from 'vitest'
import { markPageText } from './pdfText.js'
import { verifyPartyDirector, verifyPartyIdeologySequence } from './partyListEvidence.js'

function label(value: string, citation: string, page = 1) {
  return { etiqueta: { valor: value, pagina: page, cita: citation } }
}

describe('verificación de etiquetas ideológicas y directivos', () => {
  it('acepta las cuatro primeras etiquetas contiguas en el orden de la cita', () => {
    const citation = 'Ideología Neoliberalismo Conservadurismo fiscal Nacionalismo liberal Populismo de derecha Republicanismo'
    const pages = [markPageText(`${citation} ${'La fuente contiene el perfil y otros datos del partido. '.repeat(2)}`, 1)]

    expect(verifyPartyIdeologySequence([
      label('Neoliberalismo', citation),
      label('Conservadurismo fiscal', citation),
      label('Nacionalismo liberal', citation),
      label('Populismo de derecha', citation),
    ], pages)).toEqual({ valid: true, reason: null })
  })

  it('rechaza etiquetas que omiten una posición o tienen separadores no puntuacionales', () => {
    const citation = 'Ideología Antineoliberalismo Conservadurismo etiqueta omitida Mariateguismo Antifujimorismo'
    const pages = [markPageText(`${citation} ${'La fuente contiene el perfil y otros datos del partido. '.repeat(2)}`, 1)]

    expect(verifyPartyIdeologySequence([
      label('Antineoliberalismo', citation),
      label('Conservadurismo', citation),
      label('Mariateguismo', citation),
      label('Antifujimorismo', citation),
    ], pages)).toMatchObject({
      valid: false,
      reason: expect.stringContaining('consecutivas'),
    })
  })

  it('ignora referencias de Wikipedia al comprobar las etiquetas consecutivas', () => {
    const citation = 'Ideología Antineoliberalismo 2 Conservadurismo 3 Mariateguismo 4 Antifujimorismo[5]'
    const pages = [markPageText(`${citation} Posición centro. ${'La fuente contiene el perfil y otros datos del partido. '.repeat(2)}`, 1)]

    expect(verifyPartyIdeologySequence([
      label('Antineoliberalismo', citation),
      label('Conservadurismo', citation),
      label('Mariateguismo', citation),
      label('Antifujimorismo', citation),
    ], pages)).toEqual({ valid: true, reason: null })
  })

  it('rechaza si la cita individual no contiene literalmente el valor o no comparte página', () => {
    const citation = 'Ideología Neoliberalismo Conservadurismo fiscal Nacionalismo liberal Populismo de derecha'
    const pages = [markPageText(`${citation} ${'La fuente contiene el perfil y otros datos del partido. '.repeat(2)}`, 1)]

    expect(verifyPartyIdeologySequence([
      label('Neoliberalismo', citation),
      label('Conservadurismo fiscal', citation),
      label('Nacionalismo liberal', citation),
      label('Populismo de derecha', 'Ideología Nacionalismo liberal', 2),
    ], pages).valid).toBe(false)
  })

  it('exige nombre y cargo de directivo citados en una cita de al menos ocho palabras', () => {
    const citation = 'Partido SíCreo Presidente Carlos Espá Vicepresidente Fernando Espá Secretario general Melitza Yanzich'
    const pages = [markPageText(`${citation} ${'La fuente contiene el perfil y otros datos del partido. '.repeat(2)}`, 1)]

    expect(verifyPartyDirector({
      cargo: { valor: 'Presidente', pagina: 1, cita: citation },
      nombre: { valor: 'Carlos Espá', pagina: 1, cita: citation },
      orden: 1,
    }, pages)).toEqual({ valid: true, reason: null })
    expect(verifyPartyDirector({
      cargo: { valor: 'Presidente', pagina: 1, cita: citation },
      nombre: { valor: 'Carlos Espá', pagina: 1, cita: 'Carlos Espá' },
      orden: 1,
    }, pages).reason).toContain('menos de ocho')
  })
})
