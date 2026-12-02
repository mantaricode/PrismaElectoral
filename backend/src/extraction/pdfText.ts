import { readFile } from 'node:fs/promises'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

export const LOW_TEXT_THRESHOLD = 100
export const MAX_LOW_TEXT_RATIO = 0.2

export type ExtractedPage = {
  page: number
  text: string
  characterCount: number
  possibleScan: boolean
}

export function normalizeCitationText(value: string) {
  return value
    .replace(/-\s*\r?\n\s*/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es')
    .trim()
}

export function citationAppearsOnPage(citation: string, pageText: string) {
  const normalizedCitation = normalizeCitationText(citation)
  return normalizedCitation.length > 0 &&
    normalizeCitationText(pageText).includes(normalizedCitation)
}

export function markPageText(text: string, page: number): ExtractedPage {
  const characterCount = text.replace(/\s+/gu, '').length
  return {
    page,
    text,
    characterCount,
    possibleScan: characterCount < LOW_TEXT_THRESHOLD,
  }
}

export function shouldStopForPossibleScans(pages: readonly ExtractedPage[]) {
  return pages.length > 0 &&
    pages.filter((page) => page.possibleScan).length / pages.length > MAX_LOW_TEXT_RATIO
}

export async function extractPdfPages(pdfPath: string): Promise<ExtractedPage[]> {
  const bytes = await readFile(pdfPath)
  const task = getDocument({ data: new Uint8Array(bytes) })
  const document = await task.promise
  const pages: ExtractedPage[] = []
  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber)
      const content = await page.getTextContent()
      let text = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        text += item.str
        text += item.hasEOL ? '\n' : ' '
      }
      pages.push(markPageText(text, pageNumber))
      page.cleanup()
    }
    return pages
  } finally {
    await task.destroy()
  }
}
