import { describe, expect, it } from 'vitest'
import {
  findPartyProfileValorativeTerms,
  partyProfileLexicalCoverage,
  verifyPartyProfileEvidence,
  verifyPartyProfileLexicalCoverage,
} from './partyProfileEvidence.js'
import { markPageText } from './pdfText.js'

const quote = 'Partido Político SíCreo registró su inscripción el diecinueve de marzo de dos mil veinticuatro.'
const pages = [markPageText(
  `${quote} Partido Político SíCreo registró su inscripción. ${'El documento también describe su organización y trayectoria política. '.repeat(2)}`,
  1,
)]

describe('verificación de evidencia del perfil partidario', () => {
  it('acepta citas literales de ocho palabras con cifras y nombres respaldados', () => {
    expect(verifyPartyProfileEvidence('lider_presidente', {
      valor: 'Partido Político SíCreo registró su inscripción.',
      pagina: 1,
      cita: quote,
    }, pages)).toBeNull()
  })

  it('rechaza citas ausentes, cortas y cifras no citadas', () => {
    expect(verifyPartyProfileEvidence('siglas', {
      valor: 'SíCreo',
      pagina: 1,
      cita: 'Partido Político SíCreo registró su inscripción.',
    }, pages)).toContain('menos de ocho')

    expect(verifyPartyProfileEvidence('membresia', {
      valor: 'SíCreo registró 250 afiliados',
      pagina: 1,
      cita: quote,
    }, pages)).toContain('Cifras no presentes')
  })

  it('rechaza nombres propios no contenidos en la cita', () => {
    expect(verifyPartyProfileEvidence('sede_principal', {
      valor: 'La sede principal se ubica en Lima.',
      pagina: 1,
      cita: quote,
    }, pages)).toContain('Nombres propios')
  })

  it('solo acepta posicion_espectro cuando aparece literalmente en la cita', () => {
    expect(verifyPartyProfileEvidence('posicion_espectro', {
      valor: 'izquierda',
      pagina: 1,
      cita: quote,
    }, pages)).toContain('literalmente')
  })

  it('deja la fecha en NULL cuando la fuente solo aporta un año', () => {
    const dateQuote = 'El documento señala que el partido fue fundado en 1992.'
    const datePages = [markPageText(
      `${dateQuote} ${'La fuente describe su registro y organización en el país. '.repeat(3)}`,
      1,
    )]
    expect(verifyPartyProfileEvidence('fecha_fundacion', {
      valor: '1992',
      pagina: 1,
      cita: dateQuote,
    }, datePages)).toContain('solo proporciona el año')
  })

  it('detecta términos valorativos sin confundir formas de otras palabras', () => {
    expect(findPartyProfileValorativeTerms('Una propuesta excelente y mejor.')).toEqual([
      'excelente',
      'mejor',
    ])
    expect(findPartyProfileValorativeTerms('Propone mejorar los servicios.')).toEqual([])
  })

  it('normaliza mayúsculas y tildes al comprobar palabras de contenido', () => {
    expect(partyProfileLexicalCoverage(
      'La organización pública propone inversión para la educación.',
      'ORGANIZACION publica propone inversion para EDUCACION.',
    )).toBe(1)
  })

  it('rechaza la descripción actual de SíCreo por quedar bajo el 85 % léxico', () => {
    const description = 'Partido político peruano fundado en 2022 por Carlos Espá, con orientación de derecha y posturas liberales y conservadoras.'
    const citation = 'El Partido SíCreo es un partido político peruano de derecha. Fue fundado el 8 de julio de 2022 por el hoy canciller del Perú, Carlos Espá.'
    const descriptionPages = [markPageText(
      `${citation} ${'La publicación también registra datos de la organización partidaria. '.repeat(2)}`,
      1,
    )]

    expect(partyProfileLexicalCoverage(description, citation)).toBeCloseTo(7 / 11)
    expect(verifyPartyProfileLexicalCoverage('descripcion_corta', {
      valor: description,
      pagina: 1,
      cita: citation,
    })).toContain('63.6 %; mínimo 85 %')
    expect(verifyPartyProfileEvidence('descripcion_corta', {
      valor: description,
      pagina: 1,
      cita: citation,
    }, descriptionPages)).toContain('63.6 %; mínimo 85 %')
  })

  it('acepta los hitos y la síntesis si al menos el 85 % de sus palabras aparece en la cita', () => {
    const origin = 'Fue fundado el 13 de agosto de 2008 como Movimiento Político Regional Perú Libre en Huancayo, Junín, por Vladimir Cerrón.'
    const originCitation = 'El 13 de agosto de 2008, Perú Libre fue fundado como «Movimiento Político Regional Perú Libre» en Huancayo, Junín, por Vladimir Cerrón.'
    const ideology = 'Marxista-leninista, mariateguista y socialista.'
    const ideologyCitation = 'Perú Libre se ha definido a sí mismo como un partido marxista-leninista mariateguista, aunque sus militantes no se identifican como comunistas, sino como socialistas.'

    expect(verifyPartyProfileLexicalCoverage('historia_origen', {
      valor: origin,
      pagina: 1,
      cita: originCitation,
    })).toBeNull()
    expect(verifyPartyProfileLexicalCoverage('ideologia_sintesis', {
      valor: ideology,
      pagina: 2,
      cita: ideologyCitation,
    })).toContain('75.0 %; mínimo 85 %')
  })
})
