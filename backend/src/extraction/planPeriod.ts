import type { ExtractedPage } from './pdfText.js'

export type PlanPeriodEvidence = {
  periodo: string
  pagina: number | null
  cita: string | null
  regla: 'rango_explicito' | 'periodo_no_explicito'
  periodoNoExplicito: boolean
  conflicto: boolean
  rangosEnConflicto: Array<{ periodo: string; frecuencia: number; paginas: number[] }>
  otrasReferenciasDeRango: Array<{ pagina: number; periodo: string; contexto: string }>
}

function normalizeSearchText(value: string) {
  return value
    .replace(/\u00a0/gu, ' ')
    .replace(/[\r\n\t]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

function quoteContext(text: string, matchIndex: number, matchLength: number) {
  const start = Math.max(0, matchIndex - 100)
  const end = Math.min(text.length, matchIndex + matchLength + 100)
  return text.slice(start, end)
}

export function findPlanPeriod(pages: readonly ExtractedPage[]): PlanPeriodEvidence {
  const foundRanges: Array<{
    page: number
    index: number
    length: number
    literal: string
    canonical: string
    context: string
    text: string
  }> = []
  const rangePattern = /\b(20\d{2})\s*(?:-|–|—|\bal\b|\ba\b)\s*(20\d{2})\b/giu

  for (const page of pages) {
    const text = normalizeSearchText(page.text)
    for (const match of text.matchAll(rangePattern)) {
      const index = match.index ?? 0
      const length = match[0].length
      const context = text.slice(Math.max(0, index - 100), index + length + 100)
      foundRanges.push({
        page: page.page,
        index,
        length,
        literal: match[0],
        canonical: `${match[1]}-${match[2]}`,
        context,
        text,
      })
    }
  }

  const eligibleRanges = foundRanges.filter(({ canonical }) => canonical.startsWith('2026-'))

  if (eligibleRanges.length > 0) {
    const groups = new Map<string, typeof foundRanges>()
    for (const range of eligibleRanges) {
      const group = groups.get(range.canonical) ?? []
      group.push(range)
      groups.set(range.canonical, group)
    }
    const rankedGroups = [...groups.entries()].sort(([leftPeriod, leftRanges], [rightPeriod, rightRanges]) => {
      const byFrequency = rightRanges.length - leftRanges.length
      if (byFrequency !== 0) return byFrequency
      const leftContextCount = leftRanges.filter(({ context }) =>
        /\b(?:plan(?:es)?\s+de\s+gobierno|propuestas?\s+de\s+gobierno|periodo|per[ií]odo|vigencia)\b/iu.test(context),
      ).length
      const rightContextCount = rightRanges.filter(({ context }) =>
        /\b(?:plan(?:es)?\s+de\s+gobierno|propuestas?\s+de\s+gobierno|periodo|per[ií]odo|vigencia)\b/iu.test(context),
      ).length
      return rightContextCount - leftContextCount ||
        leftRanges[0]!.page - rightRanges[0]!.page ||
        leftRanges[0]!.index - rightRanges[0]!.index ||
        leftPeriod.localeCompare(rightPeriod)
    })
    const [selectedPeriod, selectedRanges] = rankedGroups[0]!
    const evidence = selectedRanges[0]!
    return {
      periodo: selectedPeriod,
      pagina: evidence.page,
      cita: quoteContext(evidence.text, evidence.index, evidence.length),
      regla: 'rango_explicito',
      periodoNoExplicito: false,
      conflicto: rankedGroups.length > 1,
      rangosEnConflicto: rankedGroups.map(([periodo, ranges]) => ({
        periodo,
        frecuencia: ranges.length,
        paginas: [...new Set(ranges.map(({ page }) => page))],
      })),
      otrasReferenciasDeRango: foundRanges
        .filter(({ canonical }) => canonical !== selectedPeriod)
        .map(({ page, literal, text, index, length }) => ({
          pagina: page,
          periodo: literal,
          contexto: quoteContext(text, index, length),
        })),
    }
  }

  const cover = pages.find(({ page }) => page === 1)
  let coverCitation: string | null = null
  if (cover) {
    const text = normalizeSearchText(cover.text)
    const match = /\bELECCIONES\s+GENERALES\s+2026\b/iu.exec(text)
    if (match) {
      coverCitation = quoteContext(text, match.index, match[0].length)
    }
  }
  return {
    periodo: '2026',
    pagina: coverCitation ? 1 : null,
    cita: coverCitation,
    regla: 'periodo_no_explicito',
    periodoNoExplicito: true,
    conflicto: false,
    rangosEnConflicto: [],
    otrasReferenciasDeRango: foundRanges.map(({ page, literal, text, index, length }) => ({
      pagina: page,
      periodo: literal,
      contexto: quoteContext(text, index, length),
    })),
  }
}
