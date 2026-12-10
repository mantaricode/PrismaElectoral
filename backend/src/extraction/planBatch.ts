import type { ExtractedPage } from './pdfText.js'

export type BatchParty = {
  externalId: string
  nombre_oficial: string
}

export function maxPlanCallLimit(blockCount: number) {
  if (!Number.isSafeInteger(blockCount) || blockCount < 0) {
    throw new Error('El número de bloques debe ser un entero no negativo.')
  }
  return Math.max(40, 2 * blockCount)
}

export function remainingPlanCallLimit(blockCount: number, callsAlreadyUsed: number) {
  if (!Number.isSafeInteger(callsAlreadyUsed) || callsAlreadyUsed < 0) {
    throw new Error('Las llamadas ya usadas deben ser un entero no negativo.')
  }
  return Math.max(0, maxPlanCallLimit(blockCount) - callsAlreadyUsed)
}

export type ObservedPlanRun = {
  blocks: number
  calls: number
}

export function estimateBatchCallBudget(
  pendingBlocks: number,
  observedRuns: readonly ObservedPlanRun[],
  remainingGlobalCalls: number | null,
) {
  if (!Number.isSafeInteger(pendingBlocks) || pendingBlocks < 0) {
    throw new Error('Los bloques pendientes deben ser un entero no negativo.')
  }
  if (
    remainingGlobalCalls !== null &&
    (!Number.isSafeInteger(remainingGlobalCalls) || remainingGlobalCalls < 0)
  ) {
    throw new Error('Las llamadas globales restantes deben ser un entero no negativo.')
  }
  for (const { blocks, calls } of observedRuns) {
    if (!Number.isSafeInteger(blocks) || blocks <= 0) {
      throw new Error('Cada ejecución observada debe tener un número positivo de bloques.')
    }
    if (!Number.isSafeInteger(calls) || calls < 0) {
      throw new Error('Cada ejecución observada debe tener un número no negativo de llamadas.')
    }
  }
  const usableRuns = observedRuns.filter(({ calls }) => calls > 0)
  const totalBlocks = usableRuns.reduce((sum, run) => sum + run.blocks, 0)
  const totalCalls = usableRuns.reduce((sum, run) => sum + run.calls, 0)
  if (totalBlocks === 0) {
    return {
      observedRuns: 0,
      observedBlocks: 0,
      observedCalls: 0,
      averageCallsPerBlock: null,
      maximumObservedCallsPerBlock: null,
      expectedCalls: null,
      worstCaseCalls: null,
      expectedExceedsRemaining: false,
    }
  }
  const averageCallsPerBlock = totalCalls / totalBlocks
  const maximumObservedCallsPerBlock = usableRuns.reduce(
    (maximum, { calls, blocks }) => Math.max(maximum, calls / blocks),
    0,
  )
  const expectedCalls = pendingBlocks * averageCallsPerBlock
  const worstCaseCalls = pendingBlocks * maximumObservedCallsPerBlock
  return {
    observedRuns: usableRuns.length,
    observedBlocks: totalBlocks,
    observedCalls: totalCalls,
    averageCallsPerBlock,
    maximumObservedCallsPerBlock,
    expectedCalls,
    worstCaseCalls,
    expectedExceedsRemaining: remainingGlobalCalls !== null &&
      expectedCalls > remainingGlobalCalls,
  }
}

export function orderSelectedBatchPlans<T extends { partyId?: unknown; blocks?: unknown }>(
  plans: readonly T[],
  approvedPartyIds: readonly string[],
) {
  const order = new Map(approvedPartyIds.map((partyId, index) => [partyId, index]))
  return [...plans].sort((left, right) => {
    if (order.size > 0) {
      return (order.get(String(left.partyId)) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(String(right.partyId)) ?? Number.MAX_SAFE_INTEGER)
    }
    return Number(left.blocks) - Number(right.blocks) ||
      String(left.partyId).localeCompare(String(right.partyId), 'es')
  })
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
    /^(?:(?:partido|movimiento)\s+)?(?:(?:politico|nacional)\s+)*/u,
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
  periodoFuente?: {
    periodo?: string | null
    periodoNoExplicito?: boolean
  } | null
}

export function evaluatePlanQualityGate(report: PlanQualityInput) {
  const extracted = report.propuestasExtraidas ?? 0
  const rejected = report.cantidadPropuestasRechazadas ?? 0
  const verified = report.propuestasVerificadasAutomaticamente ?? 0
  const totalPages = report.totalPaginas ?? 0
  const noTextPages = report.paginasSinTexto ?? 0
  const pagesWithPossibleOmissions = report.paginasSinPropuestasDetalle
    ?.filter(({ estado }) =>
      estado === 'POSIBLE OMISIÓN' || estado === 'NO PROCESADA').length ?? 0
  const possibleOmissions = pagesWithPossibleOmissions + noTextPages
  const rejectionRatio = extracted === 0 ? 1 : rejected / extracted
  const omissionRatio = totalPages === 0 ? 1 : possibleOmissions / totalPages
  const hasPeriod = Boolean(report.periodoFuente?.periodo) ||
    report.periodoFuente?.periodoNoExplicito === true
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
      possibleOmissionPages: pagesWithPossibleOmissions,
      noTextPages,
      denominator: totalPages,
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
