import { tableSpecs, type CollectionName } from './v2Schemas.js'

export {
  CorpusImporterV2 as CorpusImporter,
  simulateImport,
} from './corpusImporterV2.js'

export const corpusTableNames = Object.fromEntries(
  Object.entries(tableSpecs).map(([collection, spec]) => [collection, spec.table]),
) as Record<CollectionName, string>
