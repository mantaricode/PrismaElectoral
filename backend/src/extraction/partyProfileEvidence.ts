import {
  citationAppearsOnPage,
  normalizeCitationText,
  type ExtractedPage,
} from './pdfText.js'

export const PARTY_PROFILE_VALORATIVE_TERMS = [
  'ambicioso',
  'beneficioso',
  'corrupto',
  'desastroso',
  'destacado',
  'eficaz',
  'eficiente',
  'ejemplar',
  'excelente',
  'exitoso',
  'fracaso',
  'fundamental',
  'histórico',
  'importante',
  'innovador',
  'injusto',
  'justo',
  'mejor',
  'notable',
  'peor',
  'perjudicial',
  'positivo',
  'negativo',
  'responsable',
  'sobresaliente',
  'superior',
  'inferior',
] as const

const normalizedValorativeTerms = new Set(
  PARTY_PROFILE_VALORATIVE_TERMS.map((term) => normalizeCitationText(term)),
)

const sentenceStarters = new Set([
  'ademas',
  'afirma',
  'actualmente',
  'asimismo',
  'comenzo',
  'construyo',
  'constituyo',
  'creo',
  'desde',
  'desarrollo',
  'durante',
  'el',
  'ella',
  'en',
  'establecio',
  'fue',
  'fundo',
  'hasta',
  'impulsa',
  'incluye',
  'indica',
  'inicia',
  'la',
  'las',
  'los',
  'mantiene',
  'nacio',
  'organizacion',
  'participa',
  'partido',
  'para',
  'por',
  'presenta',
  'promueve',
  'propone',
  'segun',
  'senala',
  'se',
  'surgio',
  'tambien',
  'tiene',
  'tras',
  'un',
  'una',
])

const nonContentWords = new Set([
  'a',
  'al',
  'ante',
  'aunque',
  'bajo',
  'cabe',
  'con',
  'contra',
  'como',
  'cuando',
  'de',
  'del',
  'desde',
  'donde',
  'durante',
  'e',
  'el',
  'ella',
  'en',
  'entre',
  'excepto',
  'hacia',
  'hasta',
  'la',
  'las',
  'lo',
  'los',
  'mas',
  'mediante',
  'menos',
  'mientras',
  'ni',
  'o',
  'para',
  'por',
  'porque',
  'pues',
  'que',
  'salvo',
  'segun',
  'sin',
  'sino',
  'so',
  'sobre',
  'tras',
  'u',
  'un',
  'una',
  'unas',
  'uno',
  'unos',
  'versus',
  'via',
  'y',
])

const lexicalCoverageFields = new Set([
  'descripcion_corta',
  'historia_origen',
  'historia_trayectoria',
  'historia_escenario',
  'ideologia_sintesis',
])

const shortEvidenceFields = new Set([
  'sede_principal',
  'siglas',
  'lider_presidente',
  'posicion_espectro',
])

const spanishMonths = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

export type PartyProfileEvidence = {
  valor: string | null
  pagina: number | null
  cita: string | null
}

export function findPartyProfileValorativeTerms(value: string) {
  const words = normalizeCitationText(value).match(/[\p{L}\p{N}]+/gu) ?? []
  return [...new Set(words.filter((word) => normalizedValorativeTerms.has(word)))]
}

export function partyProfileLexicalCoverage(value: string, citation: string) {
  const contentWords = normalizeCitationText(value)
    .match(/[\p{L}]+/gu)
    ?.filter((word) => !nonContentWords.has(word)) ?? []
  if (contentWords.length === 0) return 1

  const citedWords = new Set(normalizeCitationText(citation).match(/[\p{L}]+/gu) ?? [])
  const supportedWords = contentWords.filter((word) => citedWords.has(word)).length
  return supportedWords / contentWords.length
}

export function verifyPartyProfileLexicalCoverage(
  field: string,
  evidence: PartyProfileEvidence,
  minimumCoverage = 0.5,
): string | null {
  if (evidence.valor === null) return null
  if (evidence.cita === null) return 'Falta la cita para comprobar la cobertura léxica.'
  const coverage = partyProfileLexicalCoverage(evidence.valor, evidence.cita)
  if (coverage >= minimumCoverage) return null
  return `Cobertura léxica insuficiente en ${field}: ${(coverage * 100).toFixed(1)} %; mínimo ${minimumCoverage * 100} %.`
}

export function findEarliestFoundingDateEvidence(
  pages: readonly ExtractedPage[],
): PartyProfileEvidence | null {
  const datePattern = /\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+de\s+((?:19|20)\d{2})\b/giu
  const candidates: Array<PartyProfileEvidence & { timestamp: number }> = []

  for (const page of pages) {
    if (page.possibleScan) continue
    for (const match of page.text.matchAll(datePattern)) {
      const index = match.index
      if (index === undefined) continue
      const prefix = page.text.slice(Math.max(0, index - 60), index)
      const foundationMatches = [...prefix.matchAll(/fundad[oa]?|fundaci[oó]n/giu)]
      const foundationMatch = foundationMatches[foundationMatches.length - 1]
      if (!foundationMatch) continue
      const contextAfterFoundation = prefix.slice(
        (foundationMatch.index ?? 0) + foundationMatch[0].length,
      )
      if (/\b(?:inscrip|legaliz)/iu.test(contextAfterFoundation)) continue

      const day = Number(match[1])
      const monthName = match[2]!.toLocaleLowerCase('es')
      const month = spanishMonths.indexOf(
        monthName === 'setiembre' ? 'septiembre' : monthName,
      ) + 1
      const year = Number(match[3])
      if (month < 1) continue
      const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      if (!isValidIsoDate(isoDate)) continue

      const prefixStart = Math.max(0, index - 60)
      const rawEnd = Math.min(page.text.length, index + match[0].length + 60)
      const previousSpace = rawEnd === page.text.length ? rawEnd : page.text.lastIndexOf(' ', rawEnd)
      const start = prefixStart + (foundationMatch.index ?? 0)
      const end = previousSpace < start ? rawEnd : previousSpace
      const citation = page.text.slice(start, end).replace(/\s+/gu, ' ')
        .trim()
      if (
        (citation.match(/[\p{L}\p{N}]+/gu) ?? []).length < 8 ||
        !citationAppearsOnPage(citation, page.text)
      ) continue

      candidates.push({
        valor: isoDate,
        pagina: page.page,
        cita: citation,
        timestamp: Date.parse(`${isoDate}T00:00:00.000Z`),
      })
    }
  }

  candidates.sort((left, right) => left.timestamp - right.timestamp)
  const earliest = candidates[0]
  return earliest
    ? { valor: earliest.valor, pagina: earliest.pagina, cita: earliest.cita }
    : null
}

function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function citationContainsFullDate(value: string, citation: string) {
  const [year, month, day] = value.split('-')
  const normalizedCitation = normalizeCitationText(citation)
  const yearNumber = Number(year)
  const monthNumber = Number(month)
  const dayNumber = Number(day)
  const monthName = spanishMonths[monthNumber - 1]
  if (!monthName) return false

  const numericDatePatterns = [
    new RegExp(`\\b${dayNumber}[/. -]0?${monthNumber}[/. -]${yearNumber}\\b`, 'u'),
    new RegExp(`\\b0?${monthNumber}[/. -]${dayNumber}[/. -]${yearNumber}\\b`, 'u'),
    new RegExp(`\\b${yearNumber}-0?${monthNumber}-0?${dayNumber}\\b`, 'u'),
  ]
  const textualDatePattern = new RegExp(
    `\\b${dayNumber} de ${monthName} de ${yearNumber}\\b`,
    'u',
  )
  return numericDatePatterns.some((pattern) => pattern.test(normalizedCitation)) ||
    textualDatePattern.test(normalizedCitation)
}

function numberTokens(value: string) {
  return (value.match(/\d[\d.,]*/gu) ?? [])
    .map((number) => number.replace(/[.,]/gu, ''))
}

function capitalizedNameTokens(value: string) {
  const tokens = value.match(/\p{Lu}[\p{L}\p{M}]*/gu) ?? []
  return tokens
    .map((token) => normalizeCitationText(token))
    .filter((token) => token.length > 1 && !sentenceStarters.has(token))
}

export function verifyPartyProfileEvidence(
  field: string,
  evidence: PartyProfileEvidence,
  pages: readonly ExtractedPage[],
): string | null {
  if (evidence.valor === null) {
    return evidence.pagina === null && evidence.cita === null
      ? null
      : 'Un campo NULL debe tener página y cita NULL.'
  }
  if (evidence.pagina === null || evidence.cita === null) {
    return 'Falta la página o la cita del dato.'
  }

  const page = pages.find(({ page: pageNumber }) => pageNumber === evidence.pagina)
  if (!page || page.possibleScan) return 'La página indicada no tiene texto verificable.'
  if (!citationAppearsOnPage(evidence.cita, page.text)) {
    return 'La cita no aparece en la página indicada.'
  }
  if (
    !shortEvidenceFields.has(field) &&
    (evidence.cita.match(/[\p{L}\p{N}]+/gu) ?? []).length < 8
  ) {
    return 'La cita contiene menos de ocho palabras.'
  }

  const valorativeTerms = findPartyProfileValorativeTerms(evidence.valor)
  if (valorativeTerms.length > 0) {
    return `Lenguaje valorativo detectado: ${valorativeTerms.join(', ')}.`
  }

  if (
    shortEvidenceFields.has(field) &&
    !citationAppearsOnPage(evidence.valor, evidence.cita)
  ) {
    return 'El valor no aparece literalmente en la cita.'
  }

  if (field === 'fecha_fundacion') {
    if (/^(?:18|19|20)\d{2}$/u.test(evidence.valor)) {
      return citationAppearsOnPage(evidence.valor, evidence.cita)
        ? 'El documento solo proporciona el año; la fecha DATE queda en NULL.'
        : 'El año propuesto no aparece en la cita.'
    }
    if (!isValidIsoDate(evidence.valor)) {
      return 'La fecha no está completa en formato YYYY-MM-DD.'
    }
    if (!citationContainsFullDate(evidence.valor, evidence.cita)) {
      return 'La cita no acredita día, mes y año de la fecha de fundación.'
    }
  } else {
    const citedNumbers = new Set(numberTokens(evidence.cita))
    const uncitedNumbers = numberTokens(evidence.valor)
      .filter((number) => !citedNumbers.has(number))
    if (uncitedNumbers.length > 0) {
      return `Cifras no presentes en la cita: ${[...new Set(uncitedNumbers)].join(', ')}.`
    }
  }

  const citedText = normalizeCitationText(evidence.cita)
  const uncitedNames = capitalizedNameTokens(evidence.valor)
    .filter((name) => lexicalCoverageFields.has(field)
      ? !pages.some((candidate) => citationAppearsOnPage(name, candidate.text))
      : !citationAppearsOnPage(name, citedText))
  if (uncitedNames.length > 0) {
    return `Nombres propios no presentes en la cita: ${[...new Set(uncitedNames)].join(', ')}.`
  }

  if (field === 'posicion_espectro' &&
      !citationAppearsOnPage(evidence.valor, evidence.cita)) {
    return 'La posición del espectro no aparece literalmente en la cita.'
  }

  if (lexicalCoverageFields.has(field)) {
    return verifyPartyProfileLexicalCoverage(field, evidence)
  }

  return null
}
