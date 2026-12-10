import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import {
  collectionSchemas,
  validateCorpusData,
  type CollectionName,
  type CorpusRecord,
  type CorpusScope,
} from '../importer/v2Schemas.js'
import { stableId } from './extractionSupport.js'
import { citationAppearsOnPage, normalizeCitationText } from './pdfText.js'
import { catalogTopicById, resolveCatalogTopic } from '../importer/topicCatalog.js'
import {
  CITATION_RECONSTRUCTION_THRESHOLD,
  findClosestCitationWindow,
  resolveCitationPage,
  verifyPlanProposal,
} from './planVerification.js'
import {
  deduplicatePlanProposals,
  type ReconciliationCandidate,
} from './planReconciliation.js'

export const planDraftCollections = [
  'planes_gobierno',
  'propuestas',
  'temas',
  'propuesta_tema',
  'propuesta_acciones',
  'propuesta_indicadores',
] as const satisfies readonly CollectionName[]

type PlanDraftCollection = typeof planDraftCollections[number]
type PlanProposal = z.infer<typeof collectionSchemas.propuestas>[number]
type ProposalOrigin = ReconciliationCandidate<PlanProposal>['origin']

const legacyProposalSchema = z.object({
  titulo_corto: z.string().min(1),
  resumen_conciso: z.string().min(1),
  cita_textual: z.string().min(1),
  pagina_pdf_inicio: z.number().int().min(1),
  seccion_documento: z.string().nullable(),
  meta_texto: z.string().nullable(),
  temas: z.array(z.object({
    dimension: z.enum(['SOCIAL', 'ECONOMICA', 'INSTITUCIONAL', 'AMBIENTAL']),
    nombre: z.string().min(1),
  })),
  acciones: z.array(z.string()),
  indicadores: z.array(z.object({
    nombre: z.string().min(1),
    valor_meta: z.string().nullable(),
    anio_objetivo: z.number().int().nullable(),
  })),
  tiene_meta: z.boolean(),
  tiene_plazo: z.boolean(),
  tiene_presupuesto: z.boolean(),
  tiene_responsable: z.boolean(),
})

type LegacyProposal = z.infer<typeof legacyProposalSchema>

function parseDraftCollections(raw: Record<string, unknown>) {
  const parsed = {} as Record<PlanDraftCollection, CorpusRecord[]>
  const errors: string[] = []

  for (const name of planDraftCollections) {
    const result = collectionSchemas[name].safeParse(raw[name])
    if (!result.success) {
      errors.push(...result.error.issues.map((issue) =>
        `${name}[${issue.path.join('.') || 'raíz'}]: ${issue.message}`))
      parsed[name] = []
    } else {
      parsed[name] = result.data as CorpusRecord[]
    }
  }

  if (errors.length > 0) throw new Error(`Borrador inválido: ${errors.join('; ')}`)
  return parsed
}

function mergeRecords(
  name: PlanDraftCollection,
  existing: readonly CorpusRecord[],
  additions: readonly CorpusRecord[],
) {
  const merged = new Map(existing.map((record) => [record.externalId, record]))
  let added = 0

  for (const record of additions) {
    const current = merged.get(record.externalId)
    if (current) {
      if (!isDeepStrictEqual(current, record)) {
        if (
          name === 'temas' &&
          normalizeCitationText(String(current.dimension)) ===
            normalizeCitationText(String(record.dimension)) &&
          normalizeCitationText(String(current.nombre)) ===
            normalizeCitationText(String(record.nombre))
        ) continue
        throw new Error(`${name}: ${record.externalId} ya existe con datos diferentes.`)
      }
      continue
    }
    merged.set(record.externalId, record)
    added += 1
  }

  return { records: [...merged.values()], added }
}

function legacyProposalCollections(
  rawProposals: readonly unknown[],
  planId: string,
  partyId: string,
) {
  const proposals: PlanProposal[] = []
  const topics = new Map<string, CorpusRecord>()
  const proposalTopics: CorpusRecord[] = []
  const actions: CorpusRecord[] = []
  const indicators: CorpusRecord[] = []
  const partySlug = partyId.replace(/^partido:/u, '')

  for (const rawProposal of rawProposals) {
    const proposal = legacyProposalSchema.parse(rawProposal)
    const externalId = stableId(
      `propuesta:${partySlug}:${proposal.pagina_pdf_inicio}`,
      proposal.cita_textual,
    )
    proposals.push(collectionSchemas.propuestas.parse([{
      externalId,
      plan_ref: planId,
      titulo_corto: proposal.titulo_corto,
      resumen_conciso: proposal.resumen_conciso,
      cita_textual: proposal.cita_textual,
      seccion_documento: proposal.seccion_documento,
      pagina_pdf_inicio: proposal.pagina_pdf_inicio,
      meta_texto: proposal.meta_texto,
      tiene_meta: proposal.tiene_meta,
      tiene_plazo: proposal.tiene_plazo,
      tiene_presupuesto: proposal.tiene_presupuesto,
      tiene_responsable: proposal.tiene_responsable,
      verificada: false,
      verificacion: null,
    }])[0]!)

    for (const [index, topic] of proposal.temas.entries()) {
      const catalogTopic = resolveCatalogTopic(topic.nombre) ??
        catalogTopicById('tema:catalogo:otros')
      if (!catalogTopic) throw new Error('El catálogo fijo no contiene el tema Otros.')
      const topicId = catalogTopic.externalId
      topics.set(topicId, {
        externalId: topicId,
        dimension: catalogTopic.dimension,
        nombre: catalogTopic.nombre,
      })
      proposalTopics.push({
        externalId: `propuesta-tema:${externalId}:${topicId}`,
        propuesta_ref: externalId,
        tema_ref: topicId,
        es_principal: index === 0,
      })
    }
    proposal.acciones.forEach((description, index) => {
      actions.push({
        externalId: `propuesta-accion:${externalId}:${index + 1}`,
        propuesta_ref: externalId,
        orden: index + 1,
        descripcion: description,
      })
    })
    proposal.indicadores.forEach((indicator, index) => {
      indicators.push({
        externalId: `propuesta-indicador:${externalId}:${index + 1}`,
        propuesta_ref: externalId,
        ...indicator,
      })
    })
  }

  return {
    proposals,
    topics: [...topics.values()],
    proposalTopics,
    actions,
    indicators,
  }
}

function deduplicateRelations(
  name: 'propuesta_tema' | 'propuesta_acciones' | 'propuesta_indicadores',
  records: readonly CorpusRecord[],
) {
  const unique = new Map<string, CorpusRecord>()
  for (const record of records) {
    const key = name === 'propuesta_tema'
      ? `${record.propuesta_ref}\u0000${record.tema_ref}`
      : name === 'propuesta_acciones'
        ? `${record.propuesta_ref}\u0000${record.orden}\u0000${normalizeCitationText(String(record.descripcion))}`
        : [
          record.propuesta_ref,
          normalizeCitationText(String(record.nombre)),
          record.valor_meta ?? '',
          record.anio_objetivo ?? '',
        ].join('\u0000')
    const current = unique.get(key)
    if (!current) {
      unique.set(key, record)
    } else if (name === 'propuesta_tema') {
      unique.set(key, {
        ...current,
        es_principal: current.es_principal === true || record.es_principal === true,
      })
    }
  }
  return [...unique.values()]
}

export function promoteApprovedPlanDraft(
  existingRaw: Record<string, unknown>,
  draftRaw: Record<string, unknown>,
  pageEvidence: readonly { page: number; text: string }[],
  proposalPageScopes: Readonly<Record<string, readonly number[]>> = {},
  options: {
    legacyProposals?: readonly unknown[]
    legacyPages?: readonly number[]
    proposalOrigins?: Readonly<Record<string, ProposalOrigin>>
    scope?: CorpusScope
  } = {},
) {
  const scope = options.scope ?? 'all'
  const existing = validateCorpusData(existingRaw, scope)
  if (existing.errors.length > 0) {
    throw new Error(`El corpus actual no valida: ${existing.errors.join('; ')}`)
  }

  const draft = parseDraftCollections(draftRaw)
  if (draft.planes_gobierno.length !== 1) {
    throw new Error('El borrador debe contener exactamente un plan de gobierno.')
  }

  const planId = draft.planes_gobierno[0]!.externalId
  const initialDraftProposals = collectionSchemas.propuestas.parse(draftRaw.propuestas)
  const legacy = legacyProposalCollections(
    options.legacyProposals ?? [],
    planId,
    String(draft.planes_gobierno[0]!.partido_ref),
  )
  const pageTextByNumber = new Map(pageEvidence.map(({ page, text }) => [page, text]))
  const draftProposals = [
    ...initialDraftProposals,
    ...legacy.proposals,
  ]
  const proposalVerifications = draftProposals.map((proposal, index) => {
    const isLegacyProposal = index >= initialDraftProposals.length
    const origin = isLegacyProposal
      ? 'v1' as const
      : options.proposalOrigins?.[proposal.externalId] ?? 'v2+v3'
    let proposalWithMeta = {
      ...proposal,
      meta_texto: proposal.meta_texto ?? null,
    }
    const allowedPages = isLegacyProposal && options.legacyPages
      ? options.legacyPages
      : proposalPageScopes[proposal.externalId]
    let pageCorrection: { from: number; to: number } | null = null
    let citationReconstruction: { similarity: number; citation: string } | null = null
    let evidencePageText: string | undefined
    let pageResolution: ReturnType<typeof resolveCitationPage> | undefined
    if (allowedPages) {
      const scopedEvidence = pageEvidence.filter(({ page }) => allowedPages.includes(page))
      pageResolution = resolveCitationPage(
        proposal.cita_textual,
        proposal.pagina_pdf_inicio,
        scopedEvidence,
      )
      if (pageResolution.status === 'MATCH' || pageResolution.status === 'CORRECTED') {
        const resolvedPage = pageResolution.page
        evidencePageText = pageEvidence.find(({ page }) => page === resolvedPage)?.text
      }
      if (pageResolution.status === 'CORRECTED') {
        pageCorrection = { from: proposal.pagina_pdf_inicio, to: pageResolution.page }
        proposalWithMeta = {
          ...proposalWithMeta,
          pagina_pdf_inicio: pageResolution.page,
        }
      } else if (pageResolution.status === 'NOT_FOUND') {
        const closeMatches = pageEvidence
          .filter(({ page }) => allowedPages.includes(page))
          .map((evidence) => ({
            ...evidence,
            match: findClosestCitationWindow(proposal.cita_textual, evidence.text),
          }))
          .filter(({ match }) =>
            match !== null && match.similarity >= CITATION_RECONSTRUCTION_THRESHOLD)
        if (closeMatches.length === 1) {
          const match = closeMatches[0]!
          evidencePageText = match.text
          pageResolution = {
            status: 'CORRECTED',
            page: match.page,
            matchingPages: [match.page],
          }
          if (match.page !== proposal.pagina_pdf_inicio) {
            pageCorrection = { from: proposal.pagina_pdf_inicio, to: match.page }
            proposalWithMeta = { ...proposalWithMeta, pagina_pdf_inicio: match.page }
          }
        } else if (closeMatches.length > 1) {
          pageResolution = {
            status: 'AMBIGUOUS',
            page: null,
            matchingPages: closeMatches.map(({ page }) => page),
          }
        }
      }
    } else {
      evidencePageText = pageTextByNumber.get(proposal.pagina_pdf_inicio)
    }
    if (
      evidencePageText &&
      !citationAppearsOnPage(proposalWithMeta.cita_textual, evidencePageText)
    ) {
      const closeMatch = findClosestCitationWindow(
        proposalWithMeta.cita_textual,
        evidencePageText,
      )
      if (
        closeMatch &&
        closeMatch.similarity >= CITATION_RECONSTRUCTION_THRESHOLD
      ) {
        citationReconstruction = closeMatch
        proposalWithMeta = {
          ...proposalWithMeta,
          cita_textual: closeMatch.citation,
        }
      }
    }
    const result = verifyPlanProposal(
      proposalWithMeta,
      evidencePageText,
    )
    if (pageResolution?.status === 'AMBIGUOUS') {
      result.reasons.push(
        `La cita aparece en varias páginas del bloque (${pageResolution.matchingPages.join(', ')}); no se corrigió la página.`,
      )
      result.verified = false
      result.verificacion = null
    }
    return {
      proposal: {
        ...proposalWithMeta,
        ...result.proposal,
        verificada: result.verified,
        verificacion: result.verificacion,
      },
      verification: {
        externalId: proposal.externalId,
        titulo: proposal.titulo_corto,
        pagina: proposalWithMeta.pagina_pdf_inicio,
        paginaOriginal: pageCorrection?.from ?? proposal.pagina_pdf_inicio,
        paginaCorregida: pageCorrection
          ? { de: pageCorrection.from, a: pageCorrection.to, motivo: 'página corregida' }
          : null,
        citaReconstruida: citationReconstruction
          ? {
            motivo: 'cita reconstruida',
            similitud: citationReconstruction.similarity,
            citaOriginal: proposal.cita_textual,
            citaLiteral: citationReconstruction.citation,
          }
          : null,
        origen: origin,
        verificada: result.verified,
        verificacion: result.verificacion,
        motivos: result.reasons,
      },
      origin,
    }
  })
  const approvedProposals = proposalVerifications
    .filter(({ verification }) => verification.verificada)
    .map(({ proposal }) => proposal)
  if (approvedProposals.some((proposal) => proposal.plan_ref !== planId)) {
    throw new Error('Todas las propuestas aprobadas deben referenciar el plan del borrador.')
  }

  const combined = { ...existing.data }
  const addedCounts: Partial<Record<PlanDraftCollection, number>> = {}

  const existingProposals = collectionSchemas.propuestas.parse(existing.data.propuestas)
  const existingProposalTopics = collectionSchemas.propuesta_tema.parse(existing.data.propuesta_tema)
  const existingProposalActions = collectionSchemas.propuesta_acciones.parse(existing.data.propuesta_acciones)
  const existingProposalIndicators = collectionSchemas.propuesta_indicadores.parse(existing.data.propuesta_indicadores)
  const candidates: ReconciliationCandidate<PlanProposal>[] = [
    ...existingProposals.map((proposal) => ({
      proposal,
      verified: proposal.verificada === true,
      origin: 'CORPUS' as const,
    })),
    ...proposalVerifications
      .filter(({ verification }) => verification.verificada)
      .map(({ proposal, origin }) => ({
        proposal: collectionSchemas.propuestas.parse([proposal])[0]!,
        verified: true,
        origin,
      })),
  ]
  const reconciliation = deduplicatePlanProposals(candidates)
  const finalProposalIds = new Set(
    reconciliation.winners.map(({ externalId }) => externalId),
  )
  const redirectProposalIds = new Map<string, string>()
  const selectedOriginByProposalId = new Map<string, ProposalOrigin>()
  const proposalSourceKey = (externalId: string, origin: ProposalOrigin) =>
    `${externalId}\u0000${origin}`
  const selectedProposalSources = new Set<string>()
  const duplicateProposalSources = new Set<string>()
  for (const { proposal, origin } of reconciliation.selectedCandidates) {
    selectedOriginByProposalId.set(proposal.externalId, origin)
    selectedProposalSources.add(proposalSourceKey(proposal.externalId, origin))
  }
  for (const {
    discarded,
    selected,
    discardedOrigin,
  } of reconciliation.duplicates) {
    duplicateProposalSources.add(proposalSourceKey(discarded.externalId, discardedOrigin))
    if (discarded.externalId !== selected.externalId) {
      redirectProposalIds.set(discarded.externalId, selected.externalId)
    }
  }
  const proposalLedger = [
    ...existingProposals.map((proposal) => ({
      id: proposal.externalId,
      titulo: proposal.titulo_corto,
      pagina: proposal.pagina_pdf_inicio,
      origen: 'CORPUS' as const,
      estado: selectedProposalSources.has(proposalSourceKey(proposal.externalId, 'CORPUS'))
        ? 'CONSERVADA'
        : redirectProposalIds.has(proposal.externalId)
          ? `DUPLICADA: ${redirectProposalIds.get(proposal.externalId)}`
          : `MISMO ID; seleccionada desde ${selectedOriginByProposalId.get(proposal.externalId) ?? 'otra fuente'}`,
    })),
    ...proposalVerifications.map(({ proposal, verification, origin }) => ({
      id: proposal.externalId,
      titulo: proposal.titulo_corto,
      pagina: proposal.pagina_pdf_inicio,
      origen: origin,
      estado: !verification.verificada
        ? `RECHAZADA: ${verification.motivos.join(' ')}`
        : duplicateProposalSources.has(proposalSourceKey(proposal.externalId, origin))
          ? redirectProposalIds.has(proposal.externalId)
            ? `DUPLICADA: ${redirectProposalIds.get(proposal.externalId)}`
            : `MISMO ID; seleccionada desde ${selectedOriginByProposalId.get(proposal.externalId) ?? 'otra fuente'}`
          : selectedProposalSources.has(proposalSourceKey(proposal.externalId, origin))
            ? 'SELECCIONADA'
            : 'DUPLICADA',
    })),
  ]
  const incomingRelationRecords = [
    ...draft.propuesta_tema.map((record) => ({
      record,
      origin: options.proposalOrigins?.[String(record.propuesta_ref)] ?? 'v2+v3' as const,
    })),
    ...legacy.proposalTopics.map((record) => ({ record, origin: 'v1' as const })),
  ]
  const incomingActionRecords = [
    ...draft.propuesta_acciones.map((record) => ({
      record,
      origin: options.proposalOrigins?.[String(record.propuesta_ref)] ?? 'v2+v3' as const,
    })),
    ...legacy.actions.map((record) => ({ record, origin: 'v1' as const })),
  ]
  const incomingIndicatorRecords = [
    ...draft.propuesta_indicadores.map((record) => ({
      record,
      origin: options.proposalOrigins?.[String(record.propuesta_ref)] ?? 'v2+v3' as const,
    })),
    ...legacy.indicators.map((record) => ({ record, origin: 'v1' as const })),
  ]
  const remapRelations = (
    records: readonly { record: CorpusRecord; origin: ProposalOrigin }[],
  ): CorpusRecord[] => records
    .map(({ record, origin }) => {
      const sourceProposalId = String(record.propuesta_ref)
      const proposalId = redirectProposalIds.get(sourceProposalId) ?? sourceProposalId
      return {
        ...record,
        proposalId,
        origin,
        ...(proposalId !== sourceProposalId && 'es_principal' in record
          ? { es_principal: false }
          : {}),
      }
    })
    .filter(({ proposalId, origin }) =>
      finalProposalIds.has(proposalId) &&
      selectedOriginByProposalId.get(proposalId) === origin)
    .map(({ proposalId, origin: _origin, ...record }) => ({
      ...record,
      propuesta_ref: proposalId,
    }))
  const remappedProposalTopics = remapRelations([
    ...existingProposalTopics.map((record) => ({ record, origin: 'CORPUS' as const })),
    ...incomingRelationRecords,
  ])
  const remappedProposalActions = remapRelations([
    ...existingProposalActions.map((record) => ({ record, origin: 'CORPUS' as const })),
    ...incomingActionRecords,
  ])
  const remappedProposalIndicators = remapRelations([
    ...existingProposalIndicators.map((record) => ({ record, origin: 'CORPUS' as const })),
    ...incomingIndicatorRecords,
  ])
  const referencedTopics = new Set(remappedProposalTopics.map(({ tema_ref }) => String(tema_ref)))
  const proposalTopics = deduplicateRelations('propuesta_tema', [
    ...remappedProposalTopics,
  ])
  const proposalActions = deduplicateRelations('propuesta_acciones', [
    ...remappedProposalActions,
  ])
  const proposalIndicators = deduplicateRelations('propuesta_indicadores', [
    ...remappedProposalIndicators,
  ])
  const additions: Record<PlanDraftCollection, CorpusRecord[]> = {
    planes_gobierno: draft.planes_gobierno,
    propuestas: [],
    temas: [...draft.temas, ...legacy.topics]
      .filter(({ externalId }) => referencedTopics.has(externalId)),
    propuesta_tema: [],
    propuesta_acciones: [],
    propuesta_indicadores: [],
  }

  for (const name of planDraftCollections) {
    if (name === 'propuestas') {
      combined.propuestas = reconciliation.winners
      const existingIds = new Set(existingProposals.map(({ externalId }) => externalId))
      addedCounts.propuestas = reconciliation.winners
        .filter(({ externalId }) => !existingIds.has(externalId)).length
      continue
    }
    if (name === 'propuesta_tema') {
      combined.propuesta_tema = proposalTopics
      const existingIds = new Set(existingProposalTopics.map(({ externalId }) => externalId))
      addedCounts.propuesta_tema = proposalTopics
        .filter(({ externalId }) => !existingIds.has(externalId)).length
      continue
    }
    if (name === 'propuesta_acciones') {
      combined.propuesta_acciones = proposalActions
      const existingIds = new Set(existingProposalActions.map(({ externalId }) => externalId))
      addedCounts.propuesta_acciones = proposalActions
        .filter(({ externalId }) => !existingIds.has(externalId)).length
      continue
    }
    if (name === 'propuesta_indicadores') {
      combined.propuesta_indicadores = proposalIndicators
      const existingIds = new Set(existingProposalIndicators.map(({ externalId }) => externalId))
      addedCounts.propuesta_indicadores = proposalIndicators
        .filter(({ externalId }) => !existingIds.has(externalId)).length
      continue
    }
    const merged = mergeRecords(name, existing.data[name], additions[name])
    combined[name] = merged.records
    addedCounts[name] = merged.added
  }

  const validation = validateCorpusData(combined, scope)
  if (validation.errors.length > 0) {
    throw new Error(`La promoción produciría un corpus inválido: ${validation.errors.join('; ')}`)
  }
  const distinctProposalDuplicates = reconciliation.duplicates.filter(
    ({ discarded, selected }) => discarded.externalId !== selected.externalId,
  )
  const sameIdSourceCopies = reconciliation.duplicates.length - distinctProposalDuplicates.length

  return {
    data: validation.data,
    addedCounts,
    verificationReport: {
      proposalsChecked: proposalVerifications.length,
      proposalsVerified: approvedProposals.length,
      proposalsRejected: proposalVerifications.length - approvedProposals.length,
      proposalsPageCorrected: proposalVerifications.filter(({ verification }) =>
        verification.paginaCorregida !== null).length,
      proposalsReconstructed: proposalVerifications.filter(({ verification }) =>
        verification.citaReconstruida !== null).length,
      proposalsAfterDeduplication: reconciliation.winners.length,
      duplicateProposalsDiscarded: distinctProposalDuplicates.length,
      sameIdSourceCopiesMerged: sameIdSourceCopies,
      deduplicationRule: 'Solo en el mismo plan y página: título normalizado idéntico, cita normalizada idéntica o una cita normalizada contenida en la otra. Se prefiere verificada, luego cita más larga y finalmente origen más reciente.',
      proposalLedger,
      duplicates: reconciliation.duplicates.map(({ discarded, selected, discardedOrigin, selectedOrigin }) => ({
        tipo: discarded.externalId === selected.externalId
          ? 'MISMO_ID_ENTRE_FUENTES'
          : 'PROPUESTA_DUPLICADA',
        discarded: {
          externalId: discarded.externalId,
          titulo: discarded.titulo_corto,
          pagina: discarded.pagina_pdf_inicio,
          origen: discardedOrigin,
        },
        selected: {
          externalId: selected.externalId,
          titulo: selected.titulo_corto,
          pagina: selected.pagina_pdf_inicio,
          origen: selectedOrigin,
        },
        motivo: 'duplicado por título normalizado o cita casi idéntica en la misma página',
      })),
      proposals: proposalVerifications.map(({ verification }) => verification),
    },
  }
}
