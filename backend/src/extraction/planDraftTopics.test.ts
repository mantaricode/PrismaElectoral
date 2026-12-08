import { describe, expect, it } from 'vitest'
import { topicCatalog } from '../importer/topicCatalog.js'
import { createPlanDraftTopicRecords } from './planDraftTopics.js'

describe('temas de borrador de plan', () => {
  it('incluye el catálogo fijo completo aunque algunos temas no se usen', () => {
    const records = createPlanDraftTopicRecords()

    expect(records).toEqual(topicCatalog)
    expect(records).toHaveLength(14)
    expect(records.at(-1)).toMatchObject({
      externalId: 'tema:catalogo:otros',
      dimension: 'INSTITUCIONAL',
      nombre: 'Otros',
    })
  })
})
