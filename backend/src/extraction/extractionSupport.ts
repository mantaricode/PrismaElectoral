import { createHash, randomInt } from 'node:crypto'
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  citationAppearsOnPage,
  shouldStopForPossibleScans,
  type ExtractedPage,
} from './pdfText.js'

const backendDirectory = fileURLToPath(new URL('../../', import.meta.url))
export const workDirectory = resolve(backendDirectory, '.work/pdf-extraction')

export type DocumentKind = 'planes' | 'partidos' | 'hojas-de-vida'
type PartyDocumentKind = Extract<DocumentKind, 'planes' | 'partidos'>

function normalizePartyDocumentName(value: string) {
  return value
    .replace(/\.pdf$/iu, '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

function partyDocumentStem(fileName: string, kind: PartyDocumentKind) {
  const stem = normalizePartyDocumentName(fileName)
  const prefix = kind === 'planes' ? 'plandegobierno' : 'partido'
  return stem.startsWith(prefix) ? stem.slice(prefix.length) : stem
}

export function matchPartyDocumentNames(
  fileNames: readonly string[],
  partyId: string,
  kind: PartyDocumentKind,
) {
  const slugValue = partyId.replace(/^partido:/u, '')
  const expected = normalizePartyDocumentName(slugValue)
  return fileNames.filter((fileName) =>
    extname(fileName).toLocaleLowerCase('es') === '.pdf' &&
    partyDocumentStem(fileName, kind) === expected,
  )
}

export function selectPartyDocumentName(
  fileNames: readonly string[],
  partyId: string,
  kind: PartyDocumentKind,
) {
  const pdfNames = fileNames.filter((fileName) =>
    extname(fileName).toLocaleLowerCase('es') === '.pdf',
  )
  const matches = matchPartyDocumentNames(pdfNames, partyId, kind)
  const options = pdfNames.length > 0 ? pdfNames.join(', ') : '(ningún PDF)'
  if (matches.length !== 1) {
    const reason = matches.length === 0
      ? `No se encontró un PDF para ${partyId}.`
      : `Hay más de un PDF coincidente para ${partyId}: ${matches.join(', ')}.`
    throw new Error(`${reason} Opciones disponibles: ${options}.`)
  }
  return matches[0]!
}

export function slug(value: string) {
  const result = value.normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  if (!result) throw new Error('No se pudo construir un identificador externo estable.')
  return result
}

export function stableId(namespace: string, input: string) {
  const digest = createHash('sha256').update(input).digest('hex').slice(0, 16)
  return `${namespace}:${digest}`
}

export async function assertDocumentPath(kind: DocumentKind, inputPath: string) {
  const expectedDirectory = resolve(backendDirectory, '..', 'corpus', 'documents', kind)
  const targetPath = resolve(inputPath)
  if (!isAbsolute(inputPath) && targetPath === resolve(inputPath)) {
    const relativePath = relative(expectedDirectory, targetPath)
    if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
      throw new Error(`El PDF debe estar dentro de corpus/documents/${kind}/.`)
    }
  }
  const [realExpected, realTarget] = await Promise.all([
    realpath(expectedDirectory),
    realpath(targetPath),
  ])
  const relativePath = relative(realExpected, realTarget)
  if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
    throw new Error(`El PDF resuelve fuera de corpus/documents/${kind}/.`)
  }
  return { path: realTarget, fileName: basename(realTarget) }
}

export async function resolvePartyDocument(
  kind: PartyDocumentKind,
  partyId: string,
  inputPath?: string,
) {
  if (inputPath) return assertDocumentPath(kind, inputPath)

  const documentDirectory = resolve(backendDirectory, '..', 'corpus', 'documents', kind)
  const entries = await readdir(documentDirectory, { withFileTypes: true })
  const pdfNames = entries
    .filter((entry) => entry.isFile() && extname(entry.name).toLocaleLowerCase('es') === '.pdf')
    .map((entry) => entry.name)
  const fileName = selectPartyDocumentName(pdfNames, partyId, kind)
  return assertDocumentPath(kind, resolve(documentDirectory, fileName))
}

export function createRunDirectory(label: string) {
  const runId = `${Date.now()}-${randomInt(1_000_000, 10_000_000)}`
  return resolve(workDirectory, 'drafts', slug(label), runId)
}

export async function createStablePlanRunDirectory(
  label: string,
  pdfPath: string,
  model: string,
  promptVersion: string,
) {
  const digest = createHash('sha256').update(await readFile(pdfPath)).digest('hex')
  const runId = createHash('sha256')
    .update(`${digest}\0${model}\0${promptVersion}`)
    .digest('hex')
    .slice(0, 20)
  return {
    digest,
    directory: resolve(workDirectory, 'drafts', slug(label), runId),
  }
}

export function planBlockCachePath(runDirectory: string, blockNumber: number) {
  return join(runDirectory, 'blocks', `block-${String(blockNumber).padStart(4, '0')}.json`)
}

export async function writeJson(path: string, value: unknown) {
  await mkdir(resolve(path, '..'), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

export type PageGroupSplit = {
  block: number
  firstGroupSize: 2 | 3
}

export function planPageGroupSplit(partyId: string): PageGroupSplit | undefined {
  return partyId === 'partido:progresemos'
    ? { block: 12, firstGroupSize: 3 }
    : undefined
}

export function groupPages(
  pages: readonly ExtractedPage[],
  size = 5,
  split?: PageGroupSplit,
) {
  const readable = pages.filter((page) => !page.possibleScan)
  const groups: ExtractedPage[][] = []
  for (let index = 0; index < readable.length; index += size) {
    groups.push(readable.slice(index, index + size))
  }
  if (split) {
    if (!Number.isSafeInteger(split.block) || split.block < 1) {
      throw new Error('El bloque que se dividirá debe ser un entero positivo.')
    }
    const target = groups[split.block - 1]
    if (!target || split.firstGroupSize >= target.length) {
      throw new Error(`No se puede dividir el bloque ${split.block} con la distribución solicitada.`)
    }
    const first = target.slice(0, split.firstGroupSize)
    const second = target.slice(split.firstGroupSize)
    if (first.length < 2 || first.length > 3 || second.length < 2 || second.length > 3) {
      throw new Error('La división de bloques debe producir dos grupos de 2 o 3 páginas.')
    }
    groups.splice(split.block - 1, 1, first, second)
  }
  return groups
}

export function scanReport(pages: readonly ExtractedPage[], fileName: string) {
  const flagged = pages.filter((page) => page.possibleScan)
  return {
    fileName,
    totalPages: pages.length,
    possibleScanCount: flagged.length,
    possibleScanPages: flagged.map((page) => ({
      page: page.page,
      status: 'POSIBLE ESCANEO',
      detail: 'sin texto extraíble',
      characterCount: page.characterCount,
    })),
    stopped: shouldStopForPossibleScans(pages),
  }
}

export function planPreflight(
  pages: readonly ExtractedPage[],
  fileName: string,
  maxAttempts: number,
  selectedBlockNumbers?: readonly number[],
  split?: PageGroupSplit,
) {
  const report = scanReport(pages, fileName)
  const groups = groupPages(pages, 5, split)
  const selectedNumbers = selectedBlockNumbers ?? groups.map((_, index) => index + 1)
  const selectedGroups = selectedNumbers.map((block) => ({
    block,
    pages: groups[block - 1] ?? [],
  }))
  return {
    ...report,
    paginasNumeradasPor: 'posición en el visor PDF, empezando en 1',
    bloques: groups.length,
    bloquesSeleccionados: selectedGroups.map(({ block, pages: blockPages }) => ({
      bloque: block,
      paginas: blockPages.map(({ page }) => page),
      caracteresTextoPDF: blockPages.reduce((sum, page) => sum + page.text.length, 0),
    })),
    llamadasMaximas: report.stopped ? 0 : selectedGroups.length * maxAttempts,
  }
}

export function verifyQuoteOnPage(
  quote: string | null,
  pageNumber: number | null,
  pages: readonly ExtractedPage[],
) {
  if (quote === null || pageNumber === null) return false
  const page = pages.find((candidate) => candidate.page === pageNumber)
  return Boolean(page && !page.possibleScan && citationAppearsOnPage(quote, page.text))
}

export function randomReviewSample<T>(items: readonly T[], maxSample = 10) {
  if (items.length === 0) return []
  const count = Math.min(maxSample, Math.max(1, Math.ceil(items.length * 0.2)))
  const indexes = new Set<number>()
  while (indexes.size < count) indexes.add(randomInt(items.length))
  return [...indexes].map((index) => items[index]!)
}

export function toDocumentRelativePath(kind: DocumentKind, fileName: string) {
  return `documents/${kind}/${basename(fileName)}`
}
