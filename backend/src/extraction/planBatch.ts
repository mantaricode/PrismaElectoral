import type { ExtractedPage } from './pdfText.js'

export type BatchParty = {
  externalId: string
  nombre_oficial: string
}

function normalizedWords(value: string) {
  return value
    .replace(/plan\s+(?:de\s+)?gobierno/giu, ' ')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
}

function significantWords(value: string, isPartyName = false) {
  return normalizedWords(value).filter((word) => (
    !['de', 'del', 'la', 'el', 'al', 'y'].includes(word) &&
    !(isPartyName && ['partido', 'politico', 'nacional'].includes(word))
  ))
}

export function matchPlanParty(fileName: string, parties: readonly BatchParty[]) {
  const fileStem = fileName.replace(/\.pdf$/iu, '')
  const fileWords = significantWords(fileStem)
  const fileKey = fileWords.join('')
  const matches = parties.flatMap((party) => {
    const partyWords = significantWords(party.nombre_oficial, true)
    const partyKey = partyWords.join('')
    const isSubset = (small: readonly string[], large: readonly string[]) =>
      small.length > 0 && small.every((word) => large.includes(word))
    const exact = fileKey === partyKey || fileWords.join(' ') === partyWords.join(' ')
    const tokenMatch = isSubset(fileWords, partyWords) || isSubset(partyWords, fileWords)
    return exact || tokenMatch
      ? [{
        party,
        exact,
        reason: exact
          ? 'Coinciden los nombres normalizados (sin tildes, mayúsculas ni prefijo genérico).'
          : `Coincidencia única por tokens distintivos: ${fileWords.filter((word) => partyWords.includes(word)).join(', ')}.`,
      }]
      : []
  })
  return matches
}

function normalizeIdentityText(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ')
}

function identityVariants(partyName: string) {
  const normalized = normalizeIdentityText(partyName)
  const shortName = normalizeIdentityText(
    partyName.split(/\s+[-–—]\s+/u)[0] ?? partyName,
  )
  const core = normalized.replace(
    /^(?:(?:partido|movimiento)\s+)?(?:(?:politico|nacional|del|de)\s+)*/u,
    '',
  )
  const firstName = normalized.split(/\s+partido\s+/u)[0] ?? normalized
  return [...new Set([normalized, shortName, core, firstName].filter((value) => value.length > 2))]
}

function countPhrase(text: string, phrase: string) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const matches = text.match(new RegExp(`(?:^| )${escaped}(?= |$)`, 'gu'))
  return matches?.length ?? 0
}

export function inspectBatchPartyIdentity(
  pages: readonly Pick<ExtractedPage, 'page' | 'text'>[],
  partyId: string,
  parties: readonly BatchParty[],
) {
  const contentPages = pages.filter(({ page }) => page > 1)
  const normalizedPages = contentPages.map(({ page, text }) => ({
    page,
    text: ` ${normalizeIdentityText(text)} `,
  }))
  const partyMentions = (party: BatchParty) => {
    const variants = identityVariants(party.nombre_oficial)
    return normalizedPages.reduce((count, item) => {
      const pageCount = Math.max(...variants.map((variant) => countPhrase(item.text.trim(), variant)))
      return count + pageCount
    }, 0)
  }
  const target = parties.find(({ externalId }) => externalId === partyId)
  if (!target) throw new Error(`No existe el partido ${partyId} en partidos.json.`)
  const targetCount = partyMentions(target)
  const otherCounts = parties
    .filter(({ externalId }) => externalId !== partyId)
    .map((party) => ({ partyId: party.externalId, name: party.nombre_oficial, mentions: partyMentions(party) }))
    .filter(({ mentions }) => mentions > 0)
    .sort((left, right) => right.mentions - left.mentions)
  const maxOther = otherCounts[0]?.mentions ?? 0
  const mentionedPages = normalizedPages
    .filter(({ text }) => identityVariants(target.nombre_oficial)
      .some((variant) => countPhrase(text.trim(), variant) > 0))
    .map(({ page }) => page)
  return {
    partidoId: partyId,
    targetMentions: targetCount,
    mentionedPages,
    otherPartyMentions: otherCounts,
    accepted: targetCount > 0 && maxOther <= targetCount,
    reason: targetCount === 0
      ? 'El nombre asignado no aparece fuera de la carátula.'
      : maxOther > targetCount
        ? `Otro partido aparece más veces que el asignado: ${otherCounts[0]!.partyId} (${maxOther} frente a ${targetCount}).`
        : null,
    pagesSearched: contentPages.map(({ page }) => page),
  }
}

export type PlanQualityInput = {
  cantidadPropuestasRechazadas?: number
  propuestasExtraidas?: number
  propuestasVerificadasAutomaticamente?: number
  totalPaginas?: number
  paginasSinTexto?: number
  paginasSinPropuestasDetalle?: Array<{ estado?: string }>
  periodoFuente?: { periodo?: string | null } | null
}

export function evaluatePlanQualityGate(report: PlanQualityInput) {
  const extracted = report.propuestasExtraidas ?? 0
  const rejected = report.cantidadPropuestasRechazadas ?? 0
  const verified = report.propuestasVerificadasAutomaticamente ?? 0
  const contentPages = Math.max(0, (report.totalPaginas ?? 0) - (report.paginasSinTexto ?? 0))
  const possibleOmissions = report.paginasSinPropuestasDetalle
    ?.filter(({ estado }) => estado === 'POSIBLE OMISIÓN').length ?? 0
  const rejectionRatio = extracted === 0 ? 1 : rejected / extracted
  const omissionRatio = contentPages === 0 ? 1 : possibleOmissions / contentPages
  const hasPeriod = Boolean(report.periodoFuente?.periodo)
  const checks = {
    rejectionRatio: {
      passed: rejectionRatio <= 0.3,
      actual: rejectionRatio,
      maximum: 0.3,
    },
    verifiedProposals: {
      passed: verified >= 8,
      actual: verified,
      minimum: 8,
    },
    possibleOmissionRatio: {
      passed: omissionRatio <= 0.25,
      actual: omissionRatio,
      maximum: 0.25,
      numerator: possibleOmissions,
      denominator: contentPages,
    },
    periodDetected: {
      passed: hasPeriod,
      actual: report.periodoFuente?.periodo ?? null,
    },
  }
  const failures = Object.entries(checks)
    .filter(([, check]) => !check.passed)
    .map(([name]) => name)
  return { status: failures.length === 0 ? 'PASSED' as const : 'FAILED' as const, checks, failures }
}
