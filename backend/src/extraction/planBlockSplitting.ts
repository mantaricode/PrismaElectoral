import { JsonResponseTruncatedError } from './truncationError.js'

export function maxRequestsWithRecursiveSplits(pageCount: number, maxRequestsPerChunk: number) {
  if (!Number.isInteger(pageCount) || pageCount < 0 ||
      !Number.isInteger(maxRequestsPerChunk) || maxRequestsPerChunk < 0) {
    throw new Error('Los conteos de páginas y llamadas deben ser enteros no negativos.')
  }
  return pageCount === 0 ? 0 : (pageCount * 2 - 1) * maxRequestsPerChunk
}

export async function requestPlanChunkWithSplitting<Page, Result>(
  pages: readonly Page[],
  request: (pages: readonly Page[]) => Promise<Result>,
  combine: (parts: readonly Result[]) => Result,
  onSplit?: (parent: readonly Page[], left: readonly Page[], right: readonly Page[]) => void,
): Promise<Result> {
  try {
    return await request(pages)
  } catch (error) {
    if (!(error instanceof JsonResponseTruncatedError)) throw error
    if (pages.length < 2) {
      throw new Error(`No se puede dividir más el bloque truncado: ${error.message}`)
    }

    const midpoint = Math.ceil(pages.length / 2)
    const left = pages.slice(0, midpoint)
    const right = pages.slice(midpoint)
    onSplit?.(pages, left, right)
    const leftResult = await requestPlanChunkWithSplitting(left, request, combine, onSplit)
    const rightResult = await requestPlanChunkWithSplitting(right, request, combine, onSplit)
    return combine([leftResult, rightResult])
  }
}
