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
      const pages = evidence.pdfStartPage === null ? '' : ` (p. ${evidence.pdfStartPage})`
      return `"${evidence.excerpt}"${pages} [F${evidence.source.id}]`
    }).join('; ')
    const actions = proposal.actions.map((action) => action.description).join('; ')
    const indicators = proposal.indicators.map((indicator) => {
      const target = indicator.textualTarget ?? indicator.targetValue
      const baseline = indicator.baselineValue === null || indicator.baselineValue === undefined
        ? ''
        : ` (línea base: ${indicator.baselineValue}${indicator.baselineYear ? `, ${indicator.baselineYear}` : ''})`
      const targetYear = indicator.targetYear ? `, año objetivo ${indicator.targetYear}` : ''
      return `${indicator.name}${baseline}${target === null || target === undefined ? '' : `; meta: ${target}${indicator.unit ? ` ${indicator.unit}` : ''}${targetYear}`}`
    }).join('; ')
    return `Plan de gobierno de ${proposal.partyName} para ${proposal.electionName} | Candidatura relacionada: ${candidateName} (${proposal.cargoPostulado}) | Temas: ${topics}\nPropuesta: ${proposal.title}\nResumen: ${proposal.description}\nObjetivo: ${proposal.objective ?? 'No especificado'}\nPoblación objetivo: ${proposal.targetPopulation ?? 'No especificada'}\nAlcance territorial: ${proposal.territorialScope ?? 'No especificado'}\nPlazo: ${proposal.generalTimeline ?? 'No especificado'}\nAcciones registradas: ${actions || 'No especificadas'}\nIndicadores registrados: ${indicators || 'No especificados'}\nExtractos documentales: ${excerpts || 'No hay extractos vinculados'}\nFuentes: ${sourceRefs}`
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
    /\b(?:te )?recomiendo (?:votar|elegir)|deber[ií]as? (?:votar|elegir)|vota por|elige a\b/i,
    /\b(?:el|la)\s+(?:ganador|ganadora)(?:\s+de[^.!?]{0,40})?\s+(?:es|será|sera)\b|\b(?:es|será|sera)\s+(?:el|la)\s+(?:ganador|ganadora)\b|\b(?:ganó|gano|ganará|ganara)\s+(?:las|la)\s+(?:elecciones|presidencia)\b/i,
    /\b(?:compatibilidad|afinidad)\b.{0,35}(?:\b\d+(?:[.,]\d+)?\s*%|alta|media|baja)/i,
    /\b(?:mejor|peor|superior|inferior|más sólido|más sólida|más eficaz|más conveniente)\b/i,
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
  const structuredTopics: Array<{
    id: number
    name: string
    candidates: Array<{
      candidacyId: number
      name: string
      partyName: string
      proposals: Array<{
        title: string
        summary: string
        objective: string | null
        actions: string[]
        indicators: string[]
        sourceIds: number[]
        evidence: ComparisonProposal['evidence']
      }>
    }>
  }> = []

  for (const topic of selectedTopics) {
    const topicProposals = proposals.filter((proposal) => proposal.topics.some((proposalTopic) => proposalTopic.id === topic.id))
    const structuredCandidates = candidateIds.map((candidateId) => {
      const candidateName = candidateNames.get(candidateId) ?? 'Candidatura no disponible'
      const candidateProposals = topicProposals.filter((proposal) => proposal.candidacyId === candidateId)
      const firstCandidate = candidateProposals[0]
      return {
        candidacyId: candidateId,
        name: candidateName,
        partyName: firstCandidate?.partyName ?? '',
        proposals: candidateProposals.slice(0, 4).map((proposal) => ({
          title: proposal.title.replace(/\[F\d+\]/g, '').replace(/\s+/g, ' ').trim(),
          summary: proposal.description.replace(/\[F\d+\]/g, '').replace(/\s+/g, ' ').trim(),
          objective: proposal.objective,
          targetPopulation: proposal.targetPopulation,
          territorialScope: proposal.territorialScope,
          generalTimeline: proposal.generalTimeline,
          actions: proposal.actions.slice(0, 3).map((action) => action.description),
          indicators: proposal.indicators.slice(0, 3).map((indicator) => {
            const target = indicator.textualTarget ?? indicator.targetValue
            return `${indicator.name}${target === null || target === undefined ? '' : `: ${target}`}`
          }),
          sourceIds: proposal.sources.map((source) => source.id),
          evidence: proposal.evidence,
        })),
      }
    })
    structuredTopics.push({ id: topic.id, name: topic.name, candidates: structuredCandidates })
    const candidateBlocks = candidateIds.map((candidateId, index) => {
      const candidateName = candidateNames.get(candidateId) ?? 'Candidatura no disponible'
      const candidateProposals = topicProposals.filter((proposal) => proposal.candidacyId === candidateId)
      const proposalText = candidateProposals.map((proposal) => {
        const references = (proposal.sources as Source[]).map((source) => {
          sourceMap.set(source.id, source)
          const evidence = proposal.evidence.find((item) => item.source.id === source.id)
          const page = evidence?.pdfStartPage === null || evidence?.pdfStartPage === undefined
            ? ''
            : ` (p. ${evidence.pdfStartPage})`
          return `[F${source.id}]${page}`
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
    comparison: { topics: structuredTopics },
  }
}

export class AIService {
  constructor(private readonly repository = new CandidateRepository()) {}

  async answerAcrossCandidates(question: string) {
    const candidates = await this.repository.listPresidential()
    return this.answer(question, candidates.map((candidate) => candidate.id), undefined, true)
  }

  async compare(candidateIds: number[], topicIds: number[]) {
    const candidates = await Promise.all(candidateIds.map((candidateId) => this.repository.findPresidentialById(candidateId)))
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
    const documentary = buildComparisonAnswer(candidateIds, candidateNames, selectedTopics, proposals)

    if (!proposals.length) {
      return {
        ...documentary,
        comparison: { ...documentary.comparison, analysis: null, analysisError: 'No hay propuestas registradas en los temas seleccionados para comparar.' },
        timing: { systemMs: 0, providerMs: 0 },
      }
    }

    const { context, sources } = documentContext(proposals, candidateNames)
    if (sources.length === 0) {
      return {
        ...documentary,
        comparison: { ...documentary.comparison, analysis: null, analysisError: 'Las propuestas recuperadas no tienen fuentes vinculadas; no se puede generar una evaluación verificable.' },
        timing: { systemMs: 0, providerMs: 0 },
      }
    }

    const names = candidateIds.map((id) => candidateNames.get(id)).filter((name): name is string => Boolean(name)).join(' y ')
    const topics = selectedTopics.map((topic) => topic.name).join(', ')
    const question = `Compara de forma descriptiva las propuestas de ${names} en los temas ${topics}. Expón solo las diferencias y coincidencias que constan en objetivos, población destinataria, acciones, metas, plazos y alcance. No califiques ni jerarquices propuestas o partidos y no recomiendes el voto. Cada afirmación debe citar el documento y la página indicados en el contexto. Si falta información para comparar un aspecto, indícalo sin inferir resultados.`

    const providerStartedAt = Date.now()
    try {
      let totalProviderMs = 0
      let lastVerificationError = 'La respuesta de IA no incluyó citas verificables.'
      for (let attempt = 0; attempt < 2; attempt++) {
        const prompt = attempt === 0
          ? question
          : `${question}\n\nREINTENTO: la respuesta anterior no fue verificable. Incluye citas [F{id}] reales del contexto en cada diferencia y en la conclusión. No inventes códigos de fuente.`
        const generated = await generateAnswer(prompt, context, true, selectedTopics.map((topic) => topic.name), false)
        totalProviderMs += generated.providerMs
        const answer = replaceCandidateLabels(generated.answer, candidateIds, candidateNames)
        try {
          const verified = buildVerifiedAnswer(answer, sources)
          if (verified.mode === 'ai') {
            return {
              ...documentary,
              ...verified,
              comparison: { ...documentary.comparison, analysis: verified.answer, analysisError: null },
              timing: { systemMs: Math.max(0, Date.now() - providerStartedAt - totalProviderMs), providerMs: totalProviderMs },
            }
          }
        } catch (error) {
          if (!(error instanceof AppError) || error.code !== 'AI_INVALID_CITATION') throw error
          lastVerificationError = 'La respuesta incluyó referencias que no corresponden a las fuentes consultadas.'
          continue
        }
      }
      return {
        ...documentary,
        comparison: { ...documentary.comparison, analysis: null, analysisError: `${lastVerificationError} Se intentó regenerar el análisis; revisa las propuestas y fuentes mientras tanto.` },
        timing: { systemMs: Math.max(0, Date.now() - providerStartedAt - totalProviderMs), providerMs: totalProviderMs },
      }
    } catch (error) {
      if (error instanceof AppError && ['AI_NOT_CONFIGURED', 'AI_PROVIDER_ERROR', 'AI_PROVIDER_RATE_LIMITED', 'AI_TIMEOUT'].includes(error.code)) {
        const analysisError = error.code === 'AI_NOT_CONFIGURED'
          ? 'El proveedor de IA no está configurado en el backend.'
          : error.code === 'AI_PROVIDER_RATE_LIMITED'
            ? 'El proveedor de IA alcanzó su límite temporal. Intenta de nuevo más tarde.'
            : error.code === 'AI_TIMEOUT'
              ? 'La solicitud al proveedor de IA superó el tiempo de espera.'
              : 'No se pudo contactar al proveedor de IA.'
        return {
          ...documentary,
          comparison: { ...documentary.comparison, analysis: null, analysisError },
          timing: { systemMs: 0, providerMs: Date.now() - providerStartedAt },
        }
      }
      throw error
    }
  }

  async answer(question: string, candidateIds: number[], topicIds?: number[], includeProfile = false, comparisonFollowup = false) {
    const startedAt = Date.now()
    assertInScope(question)
    const candidates = await Promise.all(candidateIds.map((candidateId) =>
      comparisonFollowup ? this.repository.findPresidentialById(candidateId) : this.repository.findById(candidateId),
    ))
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
