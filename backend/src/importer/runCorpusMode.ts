import { simulateImport, type CorpusImporterV2 } from './corpusImporterV2.js'
import { pendingCandidateMessage, validateCorpusData } from './v2Schemas.js'
import type { CorpusData } from './v2Schemas.js'

export type CorpusMode = 'validate' | 'dry-run' | 'apply'

export async function runCorpusMode(
  mode: CorpusMode,
  raw: Record<string, unknown>,
  importer: Pick<CorpusImporterV2, 'apply'>,
) {
  const validation = validateCorpusData(raw)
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
    return {
      status: 'VALID' as const,
      writesPerformed: false,
      validation,
      pendingCandidates,
      counts: Object.fromEntries(
        Object.entries(validation.data).map(([name, records]) => [name, records.length]),
      ),
    }
  }
  if (mode === 'dry-run') {
    return {
      ...simulateImport(validation.data),
      writesPerformed: false,
      validation,
      pendingCandidates,
    }
  }

  const result = await importer.apply(validation.data as CorpusData)
  return { ...result, writesPerformed: true, validation, pendingCandidates }
}
