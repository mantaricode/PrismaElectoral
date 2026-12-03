import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export type PlanBlockCache<T> = {
  model: string
  promptVersion: string
  pdfSha256: string
  block: number
  pages: number[]
  completedAt: string
  result: T
}

export function parseBlockSelection(value: string | undefined, totalBlocks: number) {
  if (value === undefined) return Array.from({ length: totalBlocks }, (_, index) => index + 1)
  const parts = value.split(',').map((part) => part.trim())
  if (
    parts.length === 0 ||
    parts.some((part) => !/^[1-9]\d*$/.test(part))
  ) {
    throw new Error('--blocks requiere números positivos separados por coma, por ejemplo 1,3.')
  }
  const blocks = parts.map(Number)
  if (new Set(blocks).size !== blocks.length) {
    throw new Error('--blocks no puede repetir números de bloque.')
  }
  if (blocks.some((block) => block > totalBlocks)) {
    throw new Error(`--blocks excede el total de ${totalBlocks} bloques disponibles.`)
  }
  return blocks.sort((left, right) => left - right)
}

export async function readPlanBlockCache<T>(
  path: string,
  expected: Pick<PlanBlockCache<T>, 'model' | 'promptVersion' | 'pdfSha256' | 'block' | 'pages'>,
): Promise<PlanBlockCache<T> | null> {
  let raw: string
  try {
    raw = await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }

  let value: unknown
  try {
    value = JSON.parse(raw) as unknown
  } catch {
    throw new Error(`El cache del bloque ${expected.block} no contiene JSON válido: ${path}`)
  }
  if (!value || typeof value !== 'object') {
    throw new Error(`El cache del bloque ${expected.block} tiene una estructura inválida: ${path}`)
  }
  const cache = value as Partial<PlanBlockCache<T>>
  const matches = cache.model === expected.model &&
    cache.promptVersion === expected.promptVersion &&
    cache.pdfSha256 === expected.pdfSha256 &&
    cache.block === expected.block &&
    Array.isArray(cache.pages) &&
    cache.pages.length === expected.pages.length &&
    cache.pages.every((page, index) => page === expected.pages[index]) &&
    typeof cache.completedAt === 'string' &&
    'result' in cache
  if (!matches) {
    throw new Error(`El cache del bloque ${expected.block} no coincide con PDF, modelo, prompt o páginas actuales: ${path}`)
  }
  return cache as PlanBlockCache<T>
}

export async function writePlanBlockCache<T>(path: string, cache: PlanBlockCache<T>) {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, `${JSON.stringify(cache, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}
