import { topicCatalog } from '../importer/topicCatalog.js'

export function createPlanDraftTopicRecords() {
  return topicCatalog.map(({ externalId, dimension, nombre }) => ({
    externalId,
    dimension,
    nombre,
  }))
}
