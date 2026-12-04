import { isDeepStrictEqual } from 'node:util'
import {
  collectionSchemas,
  validateCorpusData,
  type CollectionName,
  type CorpusRecord,
} from '../importer/v2Schemas.js'
import { resolveCitationPage, verifyPlanProposal } from './planVerification.js'

export const planDraftCollections = [
  'planes_gobierno',
  'propuestas',
  'temas',
  'propuesta_tema',
  'propuesta_acciones',
  'propuesta_indicadores',
] as const satisfies readonly CollectionName[]

type PlanDraftCollection = typeof planDraftCollections[number]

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
        throw new Error(`${name}: ${record.externalId} ya existe con datos diferentes.`)
      }
      continue
    }
    merged.set(record.externalId, record)
    added += 1
  }

  return { records: [...merged.values()], added }
}

export function promoteApprovedPlanDraft(
  existingRaw: Record<string, unknown>,
  draftRaw: Record<string, unknown>,
  pageEvidence: readonly { page: number; text: string }[],
  proposalPageScopes: Readonly<Record<string, readonly number[]>> = {},
) {
  const existing = validateCorpusData(existingRaw)
  if (existing.errors.length > 0) {
    throw new Error(`El corpus actual no valida: ${existing.errors.join('; ')}`)
  }

  const draft = parseDraftCollections(draftRaw)
  if (draft.planes_gobierno.length !== 1) {
    throw new Error('El borrador debe contener exactamente un plan de gobierno.')
  }

  const planId = draft.planes_gobierno[0]!.externalId
  const pageTextByNumber = new Map(pageEvidence.map(({ page, text }) => [page, text]))
  const draftProposals = collectionSchemas.propuestas.parse(draftRaw.propuestas)
  const proposalVerifications = draftProposals.map((proposal) => {
    let proposalWithMeta = {
      ...proposal,
      meta_texto: proposal.meta_texto ?? null,
    }
    const allowedPages = proposalPageScopes[proposal.externalId]
    let pageCorrection: { from: number; to: number } | null = null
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
      }
    } else {
      evidencePageText = pageTextByNumber.get(proposal.pagina_pdf_inicio)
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
        verificada: result.verified,
        verificacion: result.verificacion,
        motivos: result.reasons,
      },
    }
  })
  const approvedProposals = proposalVerifications
    .filter(({ verification }) => verification.verificada)
    .map(({ proposal }) => proposal)
  if (approvedProposals.some((proposal) => proposal.plan_ref !== planId)) {
    throw new Error('Todas las propuestas aprobadas deben referenciar el plan del borrador.')
  }

  const approvedIds = new Set(approvedProposals.map(({ externalId }) => externalId))
  const approvedRelations = draft.propuesta_tema.filter((relation) =>
    typeof relation.propuesta_ref === 'string' && approvedIds.has(relation.propuesta_ref))
  const referencedTopics = new Set(approvedRelations.map(({ tema_ref }) => String(tema_ref)))
  const additions: Record<PlanDraftCollection, CorpusRecord[]> = {
    planes_gobierno: draft.planes_gobierno,
    propuestas: approvedProposals,
    temas: draft.temas.filter(({ externalId }) => referencedTopics.has(externalId)),
    propuesta_tema: approvedRelations,
    propuesta_acciones: draft.propuesta_acciones.filter((item) =>
      typeof item.propuesta_ref === 'string' && approvedIds.has(item.propuesta_ref)),
    propuesta_indicadores: draft.propuesta_indicadores.filter((item) =>
      typeof item.propuesta_ref === 'string' && approvedIds.has(item.propuesta_ref)),
  }
  const combined = { ...existing.data }
  const addedCounts: Partial<Record<PlanDraftCollection, number>> = {}

  for (const name of planDraftCollections) {
    const merged = mergeRecords(name, existing.data[name], additions[name])
    combined[name] = merged.records
    addedCounts[name] = merged.added
  }

  const validation = validateCorpusData(combined)
  if (validation.errors.length > 0) {
    throw new Error(`La promoción produciría un corpus inválido: ${validation.errors.join('; ')}`)
  }

  return {
    data: validation.data,
    addedCounts,
    verificationReport: {
      proposalsChecked: proposalVerifications.length,
      proposalsVerified: approvedProposals.length,
      proposalsRejected: proposalVerifications.length - approvedProposals.length,
      proposalsPageCorrected: proposalVerifications.filter(({ verification }) =>
        verification.paginaCorregida !== null).length,
      proposals: proposalVerifications.map(({ verification }) => verification),
    },
  }
}
