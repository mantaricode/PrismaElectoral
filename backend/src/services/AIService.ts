import { CandidateRepository } from '../repositories/CandidateRepository.js'
import { AppError } from '../errors.js'
import { assertInScope } from '../ai/policy.js'
import { generateAnswer } from '../ai/provider.js'

type Source = { id: number; title: string; issuingOrganization: string | null; publishedAt: string | null; url: string | null; sourceType: string }
export type ComparisonProposal = Awaited<ReturnType<CandidateRepository['getProposals']>>[number]
export type ComparisonTopic = { id: number; name: string }

function documentContext(
  proposals: Awaited<ReturnType<CandidateRepository['getProposals']>>,
  candidateNames: Map<number, string>,
) {
  const sourceMap = new Map<number, Source>()
  const blocks = proposals.map((proposal) => {
    for (const source of proposal.sources as Source[]) sourceMap.set(source.id, source)
    const topics = proposal.topics.map((topic) => topic.name).join(', ') || 'Tema no clasificado'
    const sourceRefs = (proposal.sources as Source[]).map((source) => `[F${source.id}] ${source.title}`).join('; ') || 'Sin fuente asociada'
    const candidateName = candidateNames.get(proposal.candidacyId) ?? `candidatura ${proposal.candidacyId}`
    const excerpts = proposal.evidence.map((evidence) => {
      sourceMap.set(evidence.source.id, evidence.source as Source)
      return `"${evidence.excerpt}" [F${evidence.source.id}]`
    }).join('; ')
    const actions = proposal.actions.map((action) => action.description).join('; ')
    const indicators = proposal.indicators.map((indicator) => {
      const target = indicator.textualTarget ?? indicator.targetValue
      return `${indicator.name}${target === null || target === undefined ? '' : `: ${target}`}`
    }).join('; ')
    return `Plan de gobierno de ${proposal.partyName} para ${proposal.electionName} | Candidatura relacionada: ${candidateName} (${proposal.cargoPostulado}) | ${proposal.title} | Temas: ${topics}\n${proposal.description}\nAcciones registradas: ${actions || 'No especificadas'}\nIndicadores registrados: ${indicators || 'No especificados'}\nExtractos documentales: ${excerpts || 'No hay extractos vinculados'}\nFuentes: ${sourceRefs}`
  })
  return { context: blocks.join('\n\n'), sources: Array.from(sourceMap.values()), sourceMap }
}

export function replaceCandidateLabels(answer: string, candidateIds: number[], candidateNames: Map<number, string>) {
  return answer.replace(/\bCandidatura\s+(\d+)\b/gi, (label, position: string) => {
    const candidateId = candidateIds[Number(position) - 1]
    return candidateId === undefined ? label : candidateNames.get(candidateId) ?? label
  })
}

export function citedSources(answer: string, sources: Source[]) {
  const policyViolations = [
    /\b(mejor candidato|(?:te )?recomiendo (?:votar|elegir)|deber[ií]as? (?:votar|elegir)|vota por|elige a)\b/i,
    /\b(?:el|la)\s+(?:ganador|ganadora)(?:\s+de[^.!?]{0,40})?\s+(?:es|será|sera)\b|\b(?:es|será|sera)\s+(?:el|la)\s+(?:ganador|ganadora)\b|\b(?:ganó|gano|ganará|ganara)\s+(?:las|la)\s+(?:elecciones|presidencia)\b/i,
    /\b(?:compatibilidad|afinidad)\b.{0,35}(?:\b\d+(?:[.,]\d+)?\s*%|alta|media|baja|puntaje|puntuación|score)/i,
    /\b(?:ranking|puntuación|puntaje|score)\s+(?:de|para)\s+(?:los?\s+)?candidatos?\b/i,
    /\b(?:puntuaci[oó]n|puntaje|score)\b.{0,24}\b\d+/i,
  ]
  if (policyViolations.some((pattern) => pattern.test(answer))) {
    throw new AppError(502, 'AI_POLICY_VIOLATION', 'La respuesta generada no cumplió las reglas de neutralidad. Inténtalo nuevamente o consulta las fuentes directamente.')
  }
  const citedIds = Array.from(answer.matchAll(/\[F(\d+)\]/g), (match) => Number(match[1]))
  if (!citedIds.length) throw new AppError(502, 'AI_UNCITED_RESPONSE', 'La respuesta no incluyó referencias verificables. Reformula la pregunta o consulta directamente las fuentes.')
  const known = new Map(sources.map((source) => [source.id, source]))
  if (citedIds.some((id) => !known.has(id))) {
    throw new AppError(502, 'AI_INVALID_CITATION', 'No fue posible validar las referencias de la respuesta.')
  }
  return Array.from(new Set(citedIds), (id) => known.get(id)!)
}

export function buildVerifiedAnswer(answer: string, sources: Source[]) {
  try {
    return {
      answer,
      evidenceAvailable: true,
      sources: citedSources(answer, sources),
      mode: 'ai' as const,
    }
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'AI_UNCITED_RESPONSE') throw error
    return {
      answer: 'No encontré una respuesta verificable a esta consulta en las fuentes disponibles. Para evitar presentar información sin respaldo, no puedo confirmar el dato. Puedes reformular la pregunta o revisar las fuentes disponibles.',
      evidenceAvailable: false,
      sources: [],
      mode: 'evidence-only' as const,
    }
  }
}

export function buildComparisonAnswer(
  candidateIds: number[],
  candidateNames: Map<number, string>,
  selectedTopics: ComparisonTopic[],
  proposals: ComparisonProposal[],
) {
  const sourceMap = new Map<number, Source>()
  const sections: string[] = []

  for (const topic of selectedTopics) {
    const topicProposals = proposals.filter((proposal) => proposal.topics.some((proposalTopic) => proposalTopic.id === topic.id))
    const candidateBlocks = candidateIds.map((candidateId, index) => {
      const candidateName = candidateNames.get(candidateId) ?? 'Candidatura no disponible'
      const candidateProposals = topicProposals.filter((proposal) => proposal.candidacyId === candidateId)
      const proposalText = candidateProposals.map((proposal) => {
        const references = (proposal.sources as Source[]).map((source) => {
          sourceMap.set(source.id, source)
          return `[F${source.id}]`
        }).join(' ')
        const title = proposal.title.replace(/\[F\d+\]/g, '').replace(/\s+/g, ' ').trim()
        const description = proposal.description.replace(/\[F\d+\]/g, '').replace(/\s+/g, ' ').trim()
        const actions = proposal.actions.map((action) => action.description).join('; ')
        const indicators = proposal.indicators.map((indicator) => {
          const target = indicator.textualTarget ?? indicator.targetValue
          return `${indicator.name}${target === null || target === undefined ? '' : `: ${target}`}`
        }).join('; ')
        const details = [actions && `Acciones: ${actions}`, indicators && `Indicadores: ${indicators}`].filter(Boolean).join('. ')
        return `**${title}** (plan de ${proposal.partyName}): ${description}${details ? ` ${details}.` : ''}${references ? ` ${references}` : ' (sin fuente vinculada)'}`
      })
      const content = proposalText.length
        ? proposalText.join('\n\n')
        : `En los registros de propuestas clasificados en ${topic.name} consultados para esta comparación no se encontraron propuestas de ${candidateName}.`
      return `**${candidateName}**\n\n${content}`
    })
    sections.push(`## ${topic.name}\n\n${candidateBlocks.join('\n\n')}`)
  }

  const sources = Array.from(sourceMap.values())
  return {
    answer: sections.join('\n\n'),
    evidenceAvailable: proposals.length > 0 && sources.length > 0,
    sources,
    mode: 'documentary' as const,
  }
}

export class AIService {
  constructor(private readonly repository = new CandidateRepository()) {}

  async answerAcrossCandidates(question: string) {
    const candidates = await this.repository.list()
    return this.answer(question, candidates.map((candidate) => candidate.id), undefined, true)
  }

  async compare(candidateIds: number[], topicIds: number[]) {
    const candidates = await Promise.all(candidateIds.map((candidateId) => this.repository.findById(candidateId)))
    const candidateNames = new Map(candidateIds.map((candidateId, index) => [
      candidateId,
      candidates[index]?.fullName ?? `candidatura ${index + 1}`,
    ]))
    const [availableTopics, proposals] = await Promise.all([
      this.repository.getTopics(),
      this.repository.getProposals(candidateIds, topicIds),
    ])
    const selectedTopics = topicIds
      .map((topicId) => availableTopics.find((topic) => topic.id === topicId))
      .filter((topic): topic is ComparisonTopic => Boolean(topic))
    return {
      ...buildComparisonAnswer(candidateIds, candidateNames, selectedTopics, proposals),
      timing: { systemMs: 0, providerMs: 0 },
    }
  }

  async answer(question: string, candidateIds: number[], topicIds?: number[], includeProfile = false, comparisonFollowup = false) {
    const startedAt = Date.now()
    assertInScope(question)
    const candidates = await Promise.all(candidateIds.map((candidateId) => this.repository.findById(candidateId)))
    const candidateNames = new Map(candidateIds.map((candidateId, index) => [
      candidateId,
      candidates[index]?.fullName ?? `candidatura ${index + 1}`,
    ]))
    const proposals = await this.repository.getProposals(candidateIds, topicIds)
    const { context: proposalContext, sources: proposalSources, sourceMap } = documentContext(proposals, candidateNames)
    const contextBlocks = proposalContext ? [proposalContext] : []
    if (includeProfile) {
      for (const [index, candidateId] of candidateIds.entries()) {
        const candidate = candidates[index]
        if (!candidate) continue
        const [candidateEvidence, plans, antecedents, partyEvidence] = await Promise.all([
          this.repository.getCandidateEvidence(candidateId),
          this.repository.getPlans(candidateId),
          this.repository.getAntecedents(candidateId),
          this.repository.getPartyEvidence(candidate.party.id),
        ])
        for (const evidence of candidateEvidence) {
          sourceMap.set(evidence.source.id, evidence.source as Source)
          contextBlocks.push(`Dato respaldado de ${candidate.fullName} (${evidence.supportedData}): "${evidence.excerpt}"\nFuente: [F${evidence.source.id}] ${evidence.source.title}`)
        }
        for (const evidence of partyEvidence) {
          sourceMap.set(evidence.source.id, evidence.source as Source)
          contextBlocks.push(`Dato respaldado de ${candidate.party.name} (${evidence.supportedData}): "${evidence.excerpt}"\nFuente: [F${evidence.source.id}] ${evidence.source.title}`)
        }
        for (const plan of plans) {
          for (const source of plan.sources) {
            sourceMap.set(source.id, source as Source)
            contextBlocks.push(`Plan de gobierno de ${candidate.fullName}: ${plan.title}\nFuente: [F${source.id}] ${source.title}`)
          }
        }
        for (const antecedent of antecedents) {
          for (const evidence of antecedent.evidence) {
            sourceMap.set(evidence.source.id, evidence.source as Source)
            contextBlocks.push(`Antecedente documentado de ${candidate.fullName}: ${antecedent.title}; tipo: ${antecedent.recordType}; estado jurídico: ${antecedent.legalStatus ?? 'no disponible'}; fecha: ${antecedent.eventDate ?? 'no disponible'}.\nExtracto literal: "${evidence.excerpt}"\nFuente: [F${evidence.source.id}] ${evidence.source.title}`)
          }
        }
      }
    }
    const sources = Array.from(sourceMap.values())
    const context = contextBlocks.join('\n\n')
    if (!context || !sources.length) {
      return {
        answer: 'No hay evidencia documental suficiente en el corpus disponible para responder esta consulta. La ausencia de registros no implica que no existan propuestas o información adicional.',
        evidenceAvailable: false,
        sources: [],
        mode: 'evidence-only' as const,
        timing: { systemMs: Date.now() - startedAt, providerMs: 0 },
      }
    }
    const selectedTopicNames = topicIds?.length
      ? (await this.repository.getTopics()).filter((topic) => topicIds.includes(topic.id)).map((topic) => topic.name)
      : []
    const isComparison = candidateIds.length === 2 && selectedTopicNames.length > 0
    const generated = await generateAnswer(question, context, isComparison, selectedTopicNames, isComparison && comparisonFollowup)
    const answer = replaceCandidateLabels(generated.answer, candidateIds, candidateNames)
    return {
      ...buildVerifiedAnswer(answer, sources),
      timing: { systemMs: Math.max(0, Date.now() - startedAt - generated.providerMs), providerMs: generated.providerMs },
    }
  }
}
