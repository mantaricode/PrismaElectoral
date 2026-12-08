import { describe, expect, it } from 'vitest'
import { parsePartyProfileResponse } from './partyProfileResponseParser.js'
import { JsonResponseTruncatedError } from './truncationError.js'

const evidence = { valor: 'PL', pagina: 1, cita: 'Cita ficticia de ocho palabras para probar el parser.' }

describe('parser tolerante de respuestas del perfil partidario', () => {
  it('acepta los campos en la raíz y deja los ausentes en NULL con motivo', () => {
    const parsed = parsePartyProfileResponse(JSON.stringify({ siglas: evidence }))

    expect(parsed.fields.siglas).toEqual(evidence)
    expect(parsed.fields.lider_presidente).toEqual({ valor: null, pagina: null, cita: null })
    expect(parsed.nullReasons.lider_presidente).toBe('El modelo omitió el campo.')
    expect(parsed.missingFields).toContain('lider_presidente')
  })

  it('desenvuelve el objeto bajo una clave permitida sin reportar la envoltura como desconocida', () => {
    const parsed = parsePartyProfileResponse(JSON.stringify({ formato: { siglas: evidence } }))

    expect(parsed.wrapperUsed).toBe('formato')
    expect(parsed.fields.siglas).toEqual(evidence)
    expect(parsed.ignoredKeys).toEqual([])
  })

  it.each(['datos', 'partido', 'resultado', 'ficha'])(
    'acepta la envoltura %s',
    (wrapper) => {
      const parsed = parsePartyProfileResponse(JSON.stringify({ [wrapper]: { siglas: evidence } }))
      expect(parsed.wrapperUsed).toBe(wrapper)
      expect(parsed.fields.siglas).toEqual(evidence)
    },
  )

  it('ignora y registra claves desconocidas', () => {
    const parsed = parsePartyProfileResponse(JSON.stringify({
      siglas: { ...evidence, comentario: 'extra' },
      extra: true,
    }))

    expect(parsed.ignoredKeys).toEqual(['extra', 'siglas.comentario'])
    expect(parsed.fields.siglas).toEqual(evidence)
  })

  it('registra las claves desconocidas dentro de un objeto envuelto', () => {
    const parsed = parsePartyProfileResponse(JSON.stringify({
      ficha: { siglas: evidence, extra: true },
    }))
    expect(parsed.ignoredKeys).toEqual(['extra'])
  })

  it('extrae JSON con texto anterior y posterior', () => {
    const parsed = parsePartyProfileResponse(`Respuesta del modelo:\n${JSON.stringify({ siglas: evidence })}\nFin.`)
    expect(parsed.fields.siglas).toEqual(evidence)
  })

  it('rechaza solo JSON truncado con el error de truncamiento existente', () => {
    expect(() => parsePartyProfileResponse('{"siglas":{"valor":"PL","pagina":1'))
      .toThrow(JsonResponseTruncatedError)
  })

  it('acepta campos null y las entradas planas de ideología sin invalidar la respuesta', () => {
    const parsed = parsePartyProfileResponse(JSON.stringify({
      siglas: null,
      ideologias: [evidence],
    }))

    expect(parsed.fields.siglas).toEqual({ valor: null, pagina: null, cita: null })
    expect(parsed.ideologias).toEqual([{ etiqueta: evidence }])
    expect(parsed.nullReasons.siglas).toBe('El modelo devolvió null para este campo.')
  })

  it('aplica una cita compartida explícita a las etiquetas y directivos', () => {
    const citation = 'Ideología Neoliberalismo Conservadurismo fiscal Nacionalismo liberal Populismo de derecha'
    const directorCitation = 'Partido SíCreo Presidente Carlos Espá Vicepresidente Fernando Espá Secretario general Melitza Yanzich'
    const parsed = parsePartyProfileResponse(JSON.stringify({
      ideologias: [
        { etiqueta: 'Neoliberalismo', evidencia: { pagina: 1, cita: citation } },
        { etiqueta: 'Conservadurismo fiscal', evidencia: { pagina: 1, cita: citation } },
        { etiqueta: 'Nacionalismo liberal', evidencia: { pagina: 1, cita: citation } },
        { etiqueta: 'Populismo de derecha', evidencia: { pagina: 1, cita: citation } },
      ],
      directivos: [{
        cargo: 'Presidente',
        nombre: 'Carlos Espá',
        orden: 1,
        evidencia: { valor: 'Carlos Espá', pagina: 1, cita: directorCitation },
      }],
    }))

    expect(parsed.ideologias.map(({ etiqueta }) => etiqueta)).toEqual([
      { valor: 'Neoliberalismo', pagina: 1, cita: citation },
      { valor: 'Conservadurismo fiscal', pagina: 1, cita: citation },
      { valor: 'Nacionalismo liberal', pagina: 1, cita: citation },
      { valor: 'Populismo de derecha', pagina: 1, cita: citation },
    ])
    expect(parsed.directivos).toEqual([{
      cargo: { valor: 'Presidente', pagina: 1, cita: directorCitation },
      nombre: { valor: 'Carlos Espá', pagina: 1, cita: directorCitation },
      orden: 1,
    }])
    expect(parsed.ignoredKeys).toEqual([])
  })
})
