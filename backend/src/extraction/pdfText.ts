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

export function cleanWikipediaReferenceMarkers(value: string) {
  let cleaned = value
    .replace(/\[\s*(?:(?:nota|note)\s*)?\d+\s*\]/giu, ' ')
    .replace(/[\u00B9\u00B2\u00B3\u2070-\u2079]+/gu, '')
    .replace(/(?<=\p{L})\d{1,2}\b/gu, '')
    .replace(/(?<=[.!?])\s+\d{1,2}(?:\s+\d{1,2})*(?=\s+\p{Lu})/gu, ' ')
    .replace(/(?<=\p{L})\s+\d{1,2}(?:\s+\d{1,2})*(?=[.,;:]?\s+\p{Lu})/gu, ' ')

  cleaned = cleaned.replace(
    /(\bideolog[ií]a\b)([\s\S]*?)(?=\b(?:posici[oó]n|sede|pa[ií]s|colores|membres[ií]a|historia)\b|$)/giu,
    (_match, heading: string, labels: string) => `${heading}${labels.replace(/\b\d{1,2}\b/gu, ' ')}`,
  )

  return cleaned.replace(/\s+/gu, ' ').trim()
}

export function normalizeCitationText(value: string) {
  return value
    .replace(/-\s*\r?\n\s*/g, '')
    .replace(/\[\s*(?:(?:nota|note)\s*)?\d+\s*\]/giu, ' ')
    .replace(/[\u00B9\u00B2\u00B3\u2070-\u2079]+/gu, '')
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
