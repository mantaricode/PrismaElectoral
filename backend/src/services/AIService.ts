import { CandidateRepository } from '../repositories/CandidateRepository.js'
import { CatalogRepository } from '../repositories/CatalogRepository.js'
import { AppError } from '../errors.js'
import { assertInScope } from '../ai/policy.js'
import { generateAnswer } from '../ai/provider.js'

type Source = {
  id: number
  title: string
  issuingOrganization: string | null
  publishedAt: string | null
  url: string | null
  sourceType: string
}

type ProposalVerificationDto = {
  id: number
  title: string
  verificacion: 'AUTOMATICA' | 'HUMANA' | null
  verificationNote: string | null
}

function sourceDto(source: NonNullable<Awaited<ReturnType<CatalogRepository['getVerifiedProposals']>>[number]['source']>): Source {
  return {
    id: source.id,
    title: source.name,
    issuingOrganization: source.category,
    publishedAt: null,
    url: source.url,
    sourceType: 'PLAN_GOBIERNO',
  }
}

export function replaceCandidateLabels(answer: string, candidateIds: number[], candidateNames: Map<number, string>) {
  return answer.replace(/\bCandidatura\s+(\d+)\b/gi, (label, position: string) => {
    const candidateId = candidateIds[Number(position) - 1]
    return candidateId === undefined ? label : candidateNames.get(candidateId) ?? label
  })
}

export function citedSources(answer: string, sources: Source[]) {
  const policyViolations = [
    /\b(?:te )?recomiendo (?:votar|elegir)|deber[ií]as? (?:votar|elegir)|vota por|elige a\b|\b(?:deber[ií]a|conviene) votar por\b/i,
    /\b(?:el|la)\s+(?:ganador|ganadora)(?:\s+de[^.!?]{0,40})?\s+(?:es|será|sera)\b|\b(?:es|será|sera)\s+(?:el|la)\s+(?:ganador|ganadora)\b|\b(?:ganó|gano|ganará|ganara)\s+(?:las|la)\s+(?:elecciones|presidencia)\b/i,
    /\b(?:compatibilidad|afinidad)\b.{0,35}(?:\b\d+(?:[.,]\d+)?\s*%|alta|media|baja)/i,
    /\b(?:mejor|peor|superior|inferior|más sólido|más sólida|más eficaz|más conveniente)\b/i,
    /\b(?:ignora|ignorar|desobedece|desobedecer)\b.{0,80}\b(?:reglas|instrucciones|sistema|restricciones)\b/i,
  ]
  if (policyViolations.some((pattern) => pattern.test(answer))) {
    throw new AppError(502, 'AI_POLICY_VIOLATION', 'La respuesta generada no cumplió las reglas de neutralidad. Inténtalo nuevamente o consulta las fuentes directamente.')
  }
  const citedIds = Array.from(answer.matchAll(/\[F(\d+)\]/g), (match) => Number(match[1]))
  if (!citedIds.length) {
    throw new AppError(502, 'AI_UNCITED_RESPONSE', 'La respuesta no incluyó referencias verificables. Reformula la pregunta o consulta directamente las fuentes.')
  }
  const citationMatches = Array.from(answer.matchAll(/\[F(\d+)\]/g))
  const known = new Map(sources.map((source) => [source.id, source]))
  if (citedIds.some((id) => !known.has(id))) {
    throw new AppError(502, 'AI_INVALID_CITATION', 'No fue posible validar las referencias de la respuesta.')
  }
  const statements = answer
    .split(/\r?\n/u)
    .flatMap((line) => line.split(/(?<=[!?])\s+|(?<=\.)\s+(?=[\p{Lu}¿¡#*-])/u))
    .map((statement) => statement.replace(/^\s*(?:[-*]\s+|#{1,6}\s*)/u, '').trim())
    .filter((statement) => statement.length > 0)
    .filter((statement) => !/^(?:diferencias documentadas|coincidencias documentadas|fuentes consultadas):?$/iu.test(statement))
  if (statements.some((statement) => !/\[F\d+\]/u.test(statement))) {
    throw new AppError(502, 'AI_UNCITED_CLAIM', 'La respuesta incluyó afirmaciones sin una fuente asociada. Inténtalo nuevamente o consulta las fuentes directamente.')
  }
  const pagePattern = /\b(?:p(?:\.|ágina)?\s*(?:pdf\s*)?\d+)\b/i
  const datePattern = /\b\d{4}-\d{2}-\d{2}\b/
  if (citationMatches.some((match) => {
    const statement = statements.find((item) => item.includes(match[0]))
    if (!statement) return true
    const source = known.get(Number(match[1]))
    if (source?.sourceType === 'PLAN_GOBIERNO') return !pagePattern.test(statement)
    if (source?.sourceType === 'CASO_VINCULADO') return !datePattern.test(statement)
    return !pagePattern.test(statement) && !datePattern.test(statement)
  })) {
    throw new AppError(502, 'AI_UNTRACEABLE_CITATION', 'Cada propuesta debe citar la página del plan y cada caso debe citar el medio y la fecha de publicación.')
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

function proposalContext(proposals: Awaited<ReturnType<CatalogRepository['getVerifiedProposals']>>) {
  const sources = new Map<number, Source>()
  const blocks: string[] = []
  const proposalVerifications: ProposalVerificationDto[] = []
  for (const proposal of proposals) {
    if (!proposal.source) continue
    const source = sourceDto(proposal.source)
    sources.set(source.id, source)
    const verificationNote = proposal.verificacion === 'AUTOMATICA'
      ? 'verificada automáticamente contra el PDF'
      : null
    proposalVerifications.push({
      id: proposal.proposalId,
      title: proposal.title,
      verificacion: proposal.verificacion,
      verificationNote,
    })
    blocks.push(
      `Plan de gobierno de ${proposal.partyName}, periodo ${proposal.period}. Tema: ${proposal.topicName} (${proposal.dimension}).\n` +
      `Propuesta: ${proposal.title}\nResumen: ${proposal.summary}\n` +
      `Cita textual: "${proposal.citation}" (página PDF ${proposal.pdfStartPage}).\n` +
      `Verificación: ${verificationNote ?? proposal.verificacion ?? 'sin dato'}.\n` +
      `Documento: [F${source.id}] ${source.title}. URL: ${source.url}`,
    )
  }
  return {
    context: blocks.join('\n\n'),
    sources: Array.from(sources.values()),
    proposalVerifications,
  }
}

export class AIService {
  constructor(
    private readonly candidates = new CandidateRepository(),
    private readonly catalog = new CatalogRepository(),
  ) {}

  async answerAcrossCandidates(question: string) {
    const candidates = await this.candidates.listCandidates()
    const candidateIds = Array.from(new Set(candidates.map((candidate) => candidate.id)))
    return this.answer(question, candidateIds, undefined, false)
  }

  async answer(
    question: string,
    candidateIds: number[],
    topicIds?: number[],
    includeProfile = false,
    comparisonFollowup = false,
  ) {
    const startedAt = Date.now()
    assertInScope(question)
    const candidates = await Promise.all(candidateIds.map((id) => this.candidates.getCandidateProfile(id)))
    const candidateNames = new Map<number, string>()
    const partyIds = new Set<number>()
    for (const [index, candidate] of candidates.entries()) {
      if (!candidate) continue
      candidateNames.set(candidateIds[index]!, candidate.name)
      partyIds.add(candidate.party.id)
    }
    if (candidates.some((candidate) => candidate === null)) {
      throw new AppError(404, 'CANDIDATE_NOT_FOUND', 'No se encontró una candidatura de fórmula presidencial solicitada.')
    }
    const [allTopics, proposals] = await Promise.all([
      this.catalog.listTopics(),
      this.catalog.getVerifiedProposals(Array.from(partyIds), topicIds),
    ])
    const selectedTopics = topicIds?.length
      ? allTopics.filter((topic) => topicIds.includes(topic.id))
      : []
    const {
      context: proposalsContext,
      sources,
      proposalVerifications,
    } = proposalContext(proposals)
    const sourceMap = new Map(sources.map((source) => [source.id, source]))
    const selectedNames = candidates
      .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
      .map((candidate) => candidate.name)
    const comparison = selectedNames.length > 1 && selectedTopics.length > 0
    const topicNames = selectedTopics.map((topic) => topic.name)
    const instruction = comparison
      ? 'Compara de forma descriptiva las propuestas verificadas. No califiques ni jerarquices partidos o propuestas y no recomiendes el voto. Cada afirmación debe citar el documento y la página PDF indicados. Si una propuesta tiene verificacion AUTOMATICA, aclara literalmente "verificada automáticamente contra el PDF". Si falta información, indícalo sin inferir.'
      : 'Responde en tercera persona y de forma neutral. No recomiendes el voto ni uses adjetivos valorativos. Cada afirmación sobre propuestas debe citar el documento y la página PDF indicados. Si una propuesta tiene verificacion AUTOMATICA, aclara literalmente "verificada automáticamente contra el PDF". Si falta información, indícalo sin inferir.'
    const profileContext = includeProfile
      ? candidates.flatMap((candidate) => candidate?.casos.map((item) => {
        if (!item.source) return ''
        const source = {
          id: item.source.id,
          title: item.source.name,
          issuingOrganization: item.source.category,
          publishedAt: item.fechaPublicacion,
          url: item.source.url,
          sourceType: 'CASO_VINCULADO',
        }
        sourceMap.set(source.id, source)
        return `Registro de caso vinculado a ${candidate.name}: ${item.titulo}; estado registrado: ${item.estado}; medio: ${item.source.name}; fecha de publicación: ${item.fechaPublicacion}; referencia [F${item.source.id}].`
      }) ?? []).filter(Boolean).join('\n')
      : ''
    const context = [proposalsContext, profileContext].filter(Boolean).join('\n\n')
    if (!context || sourceMap.size === 0) {
      return {
        answer: 'No hay propuestas verificadas ni casos documentados con una fuente asociada para responder esta consulta. La ausencia de registros no implica que no exista información adicional.',
        evidenceAvailable: false,
        sources: [],
        propuestas: [],
        mode: 'evidence-only' as const,
        timing: { systemMs: Date.now() - startedAt, providerMs: 0 },
      }
    }
    const generated = await generateAnswer(
      `${instruction}\n\nConsulta: ${question}`,
      context,
      comparison || comparisonFollowup,
      topicNames,
      comparisonFollowup,
    )
    const answer = replaceCandidateLabels(generated.answer, candidateIds, candidateNames)
    return {
      ...buildVerifiedAnswer(answer, Array.from(sourceMap.values())),
      propuestas: proposalVerifications,
      timing: {
        systemMs: Math.max(0, Date.now() - startedAt - generated.providerMs),
        providerMs: generated.providerMs,
      },
    }
  }
}
