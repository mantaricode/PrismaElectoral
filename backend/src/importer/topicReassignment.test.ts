import { describe, expect, it } from 'vitest'
import { topicCatalog } from './topicCatalog.js'
import {
  buildCatalogTopicReassignment,
  mapKnownTopics,
  type TopicAssignment,
} from './topicReassignment.js'

describe('reasignación al catálogo fijo de temas', () => {
  it('resuelve coincidencias exactas y alias declarados sin aproximación difusa', () => {
    const result = mapKnownTopics([
      {
        externalId: 'old:health',
        dimension: 'SOCIAL',
        nombre: 'Salud',
      },
      {
        externalId: 'old:poverty',
        dimension: 'SOCIAL',
        nombre: 'Pobreza',
      },
      {
        externalId: 'old:unknown',
        dimension: 'SOCIAL',
        nombre: 'Tema que no existe',
      },
    ])

    expect(result.mapped).toMatchObject([
      { sourceExternalId: 'old:health', targetExternalId: 'tema:catalogo:salud', method: 'EXACTO' },
      {
        sourceExternalId: 'old:poverty',
        targetExternalId: 'tema:catalogo:proteccion-social-inclusion',
        method: 'ALIAS',
      },
    ])
    expect(result.unmapped.map(({ externalId }) => externalId)).toEqual(['old:unknown'])
  })

  it('fusiona relaciones al mismo destino y conserva un principal', () => {
    const oldTopics = [
      { externalId: 'old:insecurity', dimension: 'SOCIAL', nombre: 'INSEGURIDAD' },
      {
        externalId: 'old:narcotrafficking',
        dimension: 'AMBIENTAL',
        nombre: 'Narcotráfico y cultivos ilegales',
      },
    ]
    const assignments = mapKnownTopics(oldTopics).mapped
    const result = buildCatalogTopicReassignment(oldTopics, [
      {
        externalId: 'relation:one',
        propuesta_ref: 'proposal:one',
        tema_ref: oldTopics[0]!.externalId,
        es_principal: true,
      },
      {
        externalId: 'relation:two',
        propuesta_ref: 'proposal:one',
        tema_ref: oldTopics[1]!.externalId,
        es_principal: false,
      },
    ], assignments)

    expect(result.topics).toEqual(topicCatalog.map((topic) => ({ ...topic })))
    expect(result.proposalTopics).toEqual([{
      externalId: 'propuesta-tema:proposal:one:tema:catalogo:seguridad-ciudadana',
      propuesta_ref: 'proposal:one',
      tema_ref: 'tema:catalogo:seguridad-ciudadana',
      es_principal: true,
    }])
  })

  it('rechaza mapeos incompletos, destinos ajenos y relaciones sin un principal', () => {
    const topic = {
      externalId: 'old:topic',
      dimension: 'SOCIAL',
      nombre: 'Salud',
    }
    const assignment: TopicAssignment = {
      sourceExternalId: topic.externalId,
      sourceDimension: topic.dimension,
      sourceName: topic.nombre,
      targetExternalId: 'tema:catalogo:salud',
      method: 'EXACTO',
    }
    const relation = {
      externalId: 'relation:one',
      propuesta_ref: 'proposal:one',
      tema_ref: topic.externalId,
      es_principal: false,
    }

    expect(() => buildCatalogTopicReassignment([topic], [relation], [])).toThrow(
      'Faltan mapeos',
    )
    expect(() => buildCatalogTopicReassignment([topic], [relation], [{
      ...assignment,
      targetExternalId: 'tema:outside',
    }])).toThrow('no pertenece al catálogo')
    expect(() => buildCatalogTopicReassignment([topic], [relation], [assignment])).toThrow(
      'exactamente uno principal',
    )
  })
})
