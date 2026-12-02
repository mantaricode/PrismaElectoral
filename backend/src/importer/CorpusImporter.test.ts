import { describe, expect, it } from 'vitest'
import {
  corpusTableNames,
  simulateImport,
} from './CorpusImporter.js'
import { importOrder, validateCorpusData } from './v2Schemas.js'

describe('CorpusImporter', () => {
  it('mapea las 19 colecciones a tablas del esquema nuevo', () => {
    expect(Object.keys(corpusTableNames)).toHaveLength(19)
    expect(corpusTableNames.fuentes).toBe('fuentes')
    expect(corpusTableNames.postulaciones).toBe('postulaciones')
    expect(corpusTableNames.propuestas).toBe('propuestas')
    expect(importOrder).toContain('candidato_declaraciones')
  })

  it('simula una carga vacía sin escrituras', () => {
    const data = validateCorpusData(
      Object.fromEntries(importOrder.map((collection) => [collection, []])),
    ).data

    expect(simulateImport(data).total).toBe(0)
  })
})
