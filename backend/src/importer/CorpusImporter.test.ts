import { describe, expect, it } from 'vitest'
import {
  corpusTableNames,
  sortTopicsParentFirst,
} from './CorpusImporter.js'

describe('CorpusImporter helpers', () => {
  it('mapea las 19 colecciones a sus tablas reales', () => {
    expect(Object.keys(corpusTableNames)).toHaveLength(19)
    expect(corpusTableNames.proposal_topics).toBe('propuesta_tema')
    expect(corpusTableNames.documentary_conflicts).toBe('conflictos_documentales')
  })

  it('ordena temas padre antes que sus hijos sin depender del orden JSON', () => {
    const sorted = sortTopicsParentFirst([
      { externalId: 'topic:child', parentTopicId: 'topic:parent', name: 'Hijo', slug: 'hijo' },
      { externalId: 'topic:parent', name: 'Padre', slug: 'padre' },
    ])

    expect(sorted.map((record) => record.externalId)).toEqual(['topic:parent', 'topic:child'])
  })

  it('rechaza ciclos de jerarquía de temas', () => {
    expect(() => sortTopicsParentFirst([
      { externalId: 'topic:a', parentTopicId: 'topic:b', name: 'A', slug: 'a' },
      { externalId: 'topic:b', parentTopicId: 'topic:a', name: 'B', slug: 'b' },
    ])).toThrow('Ciclo de tema padre detectado')
  })

  it('rechaza una referencia a un tema padre inexistente', () => {
    expect(() => sortTopicsParentFirst([
      { externalId: 'topic:a', parentTopicId: 'topic:missing', name: 'A', slug: 'a' },
    ])).toThrow('Tema padre inexistente')
  })
})
