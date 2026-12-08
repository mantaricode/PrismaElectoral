import { describe, expect, it } from 'vitest'
import { findPartyProfileValorativeTerms, verifyPartyProfileEvidence } from './partyProfileEvidence.js'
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
})
