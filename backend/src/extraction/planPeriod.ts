import type { ExtractedPage } from './pdfText.js'

export type PlanPeriodEvidence = {
  periodo: '2026-2031' | '2026'
  pagina: number
  cita: string
  regla: 'rango_explicito_2026_2031' | 'fallback_elecciones_generales_2026'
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
  const foundRanges: Array<{ page: number; index: number; length: number; period: string; text: string }> = []
  const rangePattern = /\b2026\s*(?:-|–|—|\bal\b|\ba\b)\s*(20\d{2})\b/giu

  for (const page of pages) {
    const text = normalizeSearchText(page.text)
    for (const match of text.matchAll(rangePattern)) {
      foundRanges.push({
        page: page.page,
        index: match.index ?? 0,
        length: match[0].length,
        period: `2026-${match[1]}`,
        text,
      })
    }
  }

  const targetRanges = foundRanges.filter(({ period }) => period === '2026-2031')
  const otherRanges = foundRanges.filter(({ period }) => period !== '2026-2031')
  const planContextRanges = otherRanges.filter(({ text, index, length }) => {
    const context = text.slice(Math.max(0, index - 100), index + length + 100)
    return /\b(?:periodo|per[ií]odo|vigencia)\b/iu.test(context) &&
      /\b(?:plan(?:es)?\s+de\s+gobierno|propuestas?\s+de\s+gobierno)\b/iu.test(context)
  })

  if (targetRanges.length > 0) {
    if (planContextRanges.length > 0) {
      throw new Error(
        `Se encontraron rangos de periodo incompatibles para el plan: ${planContextRanges.map(({ page, period }) => `${period} en página ${page}`).join(', ')}.`,
      )
    }
    const evidence = targetRanges[0]!
    return {
      periodo: '2026-2031',
      pagina: evidence.page,
      cita: quoteContext(evidence.text, evidence.index, evidence.length),
      regla: 'rango_explicito_2026_2031',
      otrasReferenciasDeRango: otherRanges.map(({ page, period, text, index, length }) => ({
        pagina: page,
        periodo: period,
        contexto: quoteContext(text, index, length),
      })),
    }
  }

  if (otherRanges.length > 0) {
    throw new Error(
      `Se encontraron rangos explícitos distintos de 2026-2031: ${otherRanges.map(({ page, period }) => `${period} en página ${page}`).join(', ')}.`,
    )
  }

  const cover = pages.find(({ page }) => page === 1)
  if (cover) {
    const text = normalizeSearchText(cover.text)
    const match = /\bELECCIONES\s+GENERALES\s+2026\b/iu.exec(text)
    if (match) {
      return {
        periodo: '2026',
        pagina: 1,
        cita: quoteContext(text, match.index, match[0].length),
        regla: 'fallback_elecciones_generales_2026',
        otrasReferenciasDeRango: [],
      }
    }
  }

  throw new Error('No se encontró un rango explícito ni la evidencia de carátula “Elecciones Generales 2026”.')
}
