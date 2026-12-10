import type { CorpusImporterV2 } from './corpusImporterV2.js'
import {
  collectionsForScope,
  pendingCandidateMessage,
  validateCorpusData,
} from './v2Schemas.js'
import type { CorpusData, CorpusScope } from './v2Schemas.js'

export type CorpusMode = 'validate' | 'dry-run' | 'apply'
type CorpusRunner = Pick<CorpusImporterV2, 'apply'> & {
  dryRun?: CorpusImporterV2['dryRun']
}

export async function runCorpusMode(
  mode: CorpusMode,
  raw: Record<string, unknown>,
  importer: CorpusRunner,
  scope: CorpusScope = 'all',
) {
  const validation = validateCorpusData(raw, scope)
  if (validation.errors.length > 0) {
    return {
      status: 'FAILED' as const,
      writesPerformed: false,
      validation,
      errors: validation.errors,
    }
  }

  const pendingCandidates = validation.pendingCandidates
  if (mode === 'apply' && pendingCandidates.length > 0) {
    return {
      status: 'FAILED' as const,
      writesPerformed: false,
      validation,
      pendingCandidates,
      errors: [`BLOQUEO DE SEGURIDAD: ${pendingCandidateMessage(pendingCandidates)}`],
    }
  }

  if (mode === 'validate') {
    const counts = scope === 'all'
      ? Object.fromEntries(
        Object.entries(validation.data).map(([name, records]) => [name, records.length]),
      )
      : Object.fromEntries(
        collectionsForScope(scope).map((name) => [name, validation.data[name].length]),
      )
    return {
      status: 'VALID' as const,
      writesPerformed: false,
      validation,
      pendingCandidates,
      counts,
      truncations: validation.truncations,
      normalizations: validation.normalizations,
    }
  }
  if (mode === 'dry-run') {
    if (!importer.dryRun) {
      throw new Error('El modo dry-run requiere una comprobación de unicidad de solo lectura.')
    }
    const simulation = await importer.dryRun(validation.data, scope)
    if (simulation.uniqueConflicts.length > 0) {
      return {
        status: 'FAILED' as const,
        writesPerformed: false,
        validation,
        pendingCandidates,
        uniqueConflicts: simulation.uniqueConflicts,
        truncations: validation.truncations,
        normalizations: validation.normalizations,
        errors: simulation.uniqueConflicts.map(({ table, index, externalId }) =>
          `Choque de clave única en ${table}.${index} para ${externalId}.`),
      }
    }
    return {
      ...simulation,
      writesPerformed: false,
      validation,
      pendingCandidates,
      truncations: validation.truncations,
      normalizations: validation.normalizations,
    }
  }

  const result = await importer.apply(validation.data as CorpusData, scope)
  return {
    ...result,
    writesPerformed: true,
    validation,
    pendingCandidates,
    truncations: validation.truncations,
    normalizations: validation.normalizations,
  }
}
