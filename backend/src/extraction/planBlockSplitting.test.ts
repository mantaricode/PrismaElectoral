import { describe, expect, it } from 'vitest'
import {
  maxRequestsWithRecursiveSplits,
  requestPlanChunkWithSplitting,
} from './planBlockSplitting.js'
import { MAX_BLOCK_REQUESTS } from './aiJson.js'
import { JsonResponseTruncatedError } from './truncationError.js'

describe('reintento de bloques truncados', () => {
  it('estima el máximo de llamadas según todas las divisiones posibles', () => {
    expect(MAX_BLOCK_REQUESTS).toBe(6)
    expect(maxRequestsWithRecursiveSplits(0, MAX_BLOCK_REQUESTS)).toBe(0)
    expect(maxRequestsWithRecursiveSplits(1, MAX_BLOCK_REQUESTS)).toBe(6)
    expect(maxRequestsWithRecursiveSplits(5, MAX_BLOCK_REQUESTS)).toBe(54)
  })

  it('divide las páginas en mitades y no repite la petición truncada', async () => {
    const pages = [12, 13, 14, 15, 16]
    const requests: number[][] = []
    const splits: number[][][] = []
    const result = await requestPlanChunkWithSplitting(
      pages,
      async (chunk) => {
        requests.push([...chunk])
        if (chunk.length > 2) throw new JsonResponseTruncatedError('finish_reason=length')
        return { propuestas: chunk.map((page) => page) }
      },
      (parts) => ({ propuestas: parts.flatMap(({ propuestas }) => propuestas) }),
      (parent, left, right) => splits.push([ [...parent], [...left], [...right] ]),
    )

    expect(requests).toEqual([
      [12, 13, 14, 15, 16],
      [12, 13, 14],
      [12, 13],
      [14],
      [15, 16],
    ])
    expect(splits).toEqual([
      [[12, 13, 14, 15, 16], [12, 13, 14], [15, 16]],
      [[12, 13, 14], [12, 13], [14]],
    ])
    expect(result.propuestas).toEqual([12, 13, 14, 15, 16])
  })

  it('no divide respuestas que fallan por una causa distinta de truncamiento', async () => {
    const request = async () => {
      throw new Error('schema validation failed')
    }
    await expect(requestPlanChunkWithSplitting<number, string>(
      [12, 13],
      request,
      (parts) => parts.join(','),
    )).rejects.toThrow('schema validation failed')
  })

  it('se detiene si una sola página sigue truncada', async () => {
    await expect(requestPlanChunkWithSplitting<number, string>(
      [12],
      async () => { throw new JsonResponseTruncatedError('finish_reason=length') },
      (parts) => parts.join(','),
    )).rejects.toThrow('No se puede dividir más el bloque truncado')
  })
})
