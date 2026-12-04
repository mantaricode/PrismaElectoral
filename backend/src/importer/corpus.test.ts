import { describe, expect, it } from 'vitest'
import {
  collectionSchemas,
  validateCorpusData,
} from './v2Schemas.js'
import { topicCatalog } from './topicCatalog.js'

function emptyCorpus(): Record<string, unknown> {
  const corpus: Record<string, unknown> = Object.fromEntries(
    Object.keys(collectionSchemas).map((collection) => [collection, []]),
  )
  corpus.temas = topicCatalog.map((topic) => ({ ...topic }))
  return corpus
}

describe('esquemas del corpus v2', () => {
  it('valida las 19 colecciones vacías sin leer archivos del corpus', () => {
    const result = validateCorpusData(emptyCorpus())

    expect(Object.keys(collectionSchemas)).toHaveLength(19)
    expect(result.errors).toEqual([])
  })

  it('no bloquea a candidatos sin postulación de fórmula ni datos personales', () => {
    const raw = emptyCorpus()
    raw.candidatos = [{
      externalId: 'candidato:prueba',
      nombres_completos: 'Candidato Ficticio',
    }]

    const result = validateCorpusData(raw)

    expect(result.pendingCandidates).toEqual([])
    expect(result.errors).toEqual([])
  })

  it('avisa sin invalidar validate para una fórmula pendiente', () => {
    const raw = emptyCorpus()
    raw.partidos = [{ externalId: 'partido:prueba', nombre_oficial: 'Partido de prueba' }]
    raw.candidatos = [{
      externalId: 'candidato:prueba',
      nombres_completos: 'Candidato Ficticio',
      verificado: false,
    }]
    raw.postulaciones = [{
      externalId: 'postulacion:prueba',
      candidato_ref: 'candidato:prueba',
      partido_ref: 'partido:prueba',
      cargo: 'VICEPRESIDENTE_1',
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 0,
    }]

    const result = validateCorpusData(raw)

    expect(result.errors).toEqual([])
    expect(result.pendingCandidates).toEqual([
      'candidato:prueba — Candidato Ficticio',
    ])
  })
})
