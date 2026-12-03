import { describe, expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createStablePlanRunDirectory,
  planBlockCachePath,
} from './extractionSupport.js'
import {
  parseBlockSelection,
  readPlanBlockCache,
  writePlanBlockCache,
} from './planResume.js'

describe('reanudar extracción por bloques', () => {
  it('guarda y reutiliza solo el cache del PDF, modelo, prompt y páginas correspondientes', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'plan-cache-'))
    const path = planBlockCachePath(directory, 3)
    const expected = {
      model: 'gemini-3.5-flash-lite',
      promptVersion: 'plan-v1',
      pdfSha256: 'digest',
      block: 3,
      pages: [11, 12, 13, 14, 15],
    }

    await writePlanBlockCache(path, {
      ...expected,
      completedAt: '2026-12-03T00:00:00.000Z',
      result: { propuestas: [] },
    })

    await expect(readPlanBlockCache(path, expected)).resolves.toMatchObject({
      ...expected,
      result: { propuestas: [] },
    })
    await expect(readPlanBlockCache(path, { ...expected, model: 'other-model' }))
      .rejects.toThrow('no coincide con PDF, modelo, prompt o páginas')
    await rm(directory, { recursive: true, force: true })
  })

  it('usa un directorio estable para reanudar y lo separa por modelo y versión de prompt', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'plan-run-'))
    const pdfPath = join(directory, 'plan.pdf')
    await writeFile(pdfPath, 'fake pdf bytes')

    const first = await createStablePlanRunDirectory('partido:sicreo', pdfPath, 'model-a', 'prompt-v1')
    const same = await createStablePlanRunDirectory('partido:sicreo', pdfPath, 'model-a', 'prompt-v1')
    const differentModel = await createStablePlanRunDirectory('partido:sicreo', pdfPath, 'model-b', 'prompt-v1')
    const differentPrompt = await createStablePlanRunDirectory('partido:sicreo', pdfPath, 'model-a', 'prompt-v2')

    expect(same.directory).toBe(first.directory)
    expect(differentModel.directory).not.toBe(first.directory)
    expect(differentPrompt.directory).not.toBe(first.directory)
    await rm(directory, { recursive: true, force: true })
  })

  it('elige solo los bloques solicitados y valida sus límites', () => {
    expect(parseBlockSelection('3', 8)).toEqual([3])
    expect(parseBlockSelection('2,4', 8)).toEqual([2, 4])
    expect(() => parseBlockSelection('9', 8)).toThrow('--blocks excede el total')
  })
})
