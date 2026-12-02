import { describe, expect, it } from 'vitest'
import {
  collectionSchemas,
  validateCorpusData,
} from './v2Schemas.js'

function emptyCorpus(): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(collectionSchemas).map((collection) => [collection, []]),
  )
}

describe('esquemas del corpus v2', () => {
  it('valida las 19 colecciones vacías sin leer archivos del corpus', () => {
    const result = validateCorpusData(emptyCorpus())

    expect(Object.keys(collectionSchemas)).toHaveLength(19)
    expect(result.errors).toEqual([])
  })

  it('bloquea candidatos que no fueron aprobados manualmente', () => {
    const raw = emptyCorpus()
    raw.candidatos = [{
      externalId: 'candidato:prueba',
      nombres_completos: 'Candidato Ficticio',
    }]

    const result = validateCorpusData(raw)

    expect(result.pendingCandidates).toEqual([
      'candidato:prueba — Candidato Ficticio',
    ])
    expect(result.errors.join(' ')).toContain('BLOQUEO DE SEGURIDAD')
  })

  it('permite validar el lote cuando todos los candidatos están verificados', () => {
    const raw = emptyCorpus()
    raw.candidatos = [{
      externalId: 'candidato:prueba',
      nombres_completos: 'Candidato Ficticio',
      verificado: true,
    }]

    expect(validateCorpusData(raw).errors).toEqual([])
  })
})
