import { describe, expect, it } from 'vitest'
import {
  findEarliestFoundingDateEvidence,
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
    expect(verifyPartyProfileEvidence('descripcion_corta', {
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
    }, pages)).toBeNull()

    expect(verifyPartyProfileEvidence('membresia', {
      valor: 'SíCreo registró 250 afiliados',
      pagina: 1,
      cita: quote,
    }, pages)).toContain('Cifras no presentes')
  })

  it('rechaza nombres propios no contenidos en la cita', () => {
    expect(verifyPartyProfileEvidence('descripcion_corta', {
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

  it('acepta los datos cortos si el valor aparece en una cita literal breve', () => {
    const shortPages = [markPageText(
      `Sede: Lima, Perú. Siglas: PL. ${'El documento presenta datos de la organización política. '.repeat(2)}`,
      1,
    )]
    expect(verifyPartyProfileEvidence('sede_principal', {
      valor: 'Lima, Perú',
      pagina: 1,
      cita: 'Sede: Lima, Perú.',
    }, shortPages)).toBeNull()
    expect(verifyPartyProfileEvidence('siglas', {
      valor: 'PL',
      pagina: 1,
      cita: 'Siglas: PL.',
    }, shortPages)).toBeNull()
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

  it('acepta redacción fluida si alcanza el 50 % de cobertura léxica', () => {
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
    })).toBeNull()
    expect(verifyPartyProfileEvidence('descripcion_corta', {
      valor: description,
      pagina: 1,
      cita: citation,
    }, descriptionPages)).toBeNull()
  })

  it('rechaza redacción si no llega al 50 % de cobertura léxica', () => {
    expect(verifyPartyProfileLexicalCoverage('historia_origen', {
      valor: 'Partido peruano surgido con identidad nacional',
      pagina: 1,
      cita: 'El partido surgió.',
    })).toContain('mínimo 50 %')
  })

  it('permite nombres propios citados en otra página del mismo PDF', () => {
    const citation = 'La organización informa su presencia nacional y trabajo político.'
    const samePdfPages = [
      markPageText(`${citation} ${'El documento describe sus actividades en el ámbito público. '.repeat(2)}`, 1),
      markPageText('Juan Pérez integra la organización política.', 2),
    ]

    expect(verifyPartyProfileEvidence('descripcion_corta', {
      valor: 'La organización Juan Pérez tiene trabajo político nacional.',
      pagina: 1,
      cita: citation,
    }, samePdfPages)).toBeNull()
  })

  it('elige la fecha completa más antigua vinculada a la fundación', () => {
    const source = 'Fundación 8 de julio de 2022. El partido fue fundado el 8 de junio de 2022. Se inscribió el 18 de marzo de 2024. La fuente describe el documento. '.repeat(2)
    const datePages = [markPageText(source, 1)]

    expect(findEarliestFoundingDateEvidence(datePages)).toMatchObject({
      valor: '2022-06-08',
      pagina: 1,
      cita: expect.stringContaining('8 de junio de 2022'),
    })
  })

  it('acepta hitos y síntesis con al menos 50 % de cobertura léxica', () => {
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
    })).toBeNull()
  })
})
