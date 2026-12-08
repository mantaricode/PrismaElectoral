import { AppError } from '../errors.js'
import { CatalogRepository } from '../repositories/CatalogRepository.js'

type VerifiedProposal = Awaited<ReturnType<CatalogRepository['getVerifiedProposals']>>[number]

function comparisonProposal(proposal: VerifiedProposal) {
  return {
    id: proposal.proposalId,
    title: proposal.title,
    summary: proposal.summary,
    citation: proposal.citation,
    pdfStartPage: proposal.pdfStartPage,
    metaText: proposal.metaText,
    hasMeta: proposal.hasMeta,
    hasDeadline: proposal.hasDeadline,
    hasBudget: proposal.hasBudget,
    hasResponsible: proposal.hasResponsible,
    verificacion: proposal.verificacion,
    verificationNote: proposal.verificacion === 'AUTOMATICA'
      ? 'verificada automáticamente contra el PDF'
      : null,
    indicatorCount: proposal.indicatorCount,
    plan: {
      planId: proposal.planId,
      period: proposal.period,
      pdfUrl: proposal.planUrl,
    },
    source: proposal.source,
  }
}

export class ComparisonService {
  constructor(private readonly repository = new CatalogRepository()) {}

  async compare(partyIds: number[], topicIds: number[]) {
    const [parties, topics, proposals, proposalStats] = await Promise.all([
      this.repository.getComparisonParties(partyIds),
      this.repository.getComparisonTopics(topicIds),
      this.repository.getVerifiedProposals(partyIds, topicIds),
      this.repository.getComparisonProposalStats(partyIds, topicIds),
    ])
    if (parties.length !== partyIds.length) {
      throw new AppError(400, 'INVALID_PARTY', 'Una de las organizaciones políticas seleccionadas no está disponible.')
    }
    if (topics.length !== topicIds.length) {
      throw new AppError(400, 'INVALID_TOPIC', 'Uno de los temas seleccionados no está disponible.')
    }

    return {
      topics: topicIds.map((topicId) => {
        const topic = topics.find((item) => item.id === topicId)
        if (!topic) throw new AppError(400, 'INVALID_TOPIC', 'Uno de los temas seleccionados no está disponible.')
        return {
          id: topic.id,
          dimension: topic.dimension,
          name: topic.name,
          parties: partyIds.map((partyId) => {
            const party = parties.find((item) => item.id === partyId)
            if (!party) throw new AppError(400, 'INVALID_PARTY', 'Una de las organizaciones políticas seleccionadas no está disponible.')
            const partyProposals = proposals.filter((proposal) =>
              proposal.partyId === partyId && proposal.topicId === topicId,
            )
            const primaryProposals = partyProposals.filter((proposal) => proposal.primaryTopic)
            const relatedProposals = partyProposals.filter((proposal) => !proposal.primaryTopic)
            const stats = proposalStats.find((item) =>
              item.partyId === partyId && item.topicId === topicId,
            )
            const total = stats?.total ?? 0
            const verificadas = stats?.verificadas ?? primaryProposals.length
            const noVerificadas = stats?.no_verificadas ?? Math.max(0, total - verificadas)
            return {
              party: { id: party.id, name: party.name, acronym: party.acronym },
              planLoaded: stats?.planLoaded ?? false,
              total,
              verificadas,
              no_verificadas: noVerificadas,
              excludedUnverifiedCount: noVerificadas,
              status: verificadas === 0 ? 'sin propuestas verificadas cargadas' : null,
              proposals: primaryProposals.map(comparisonProposal),
              relacionadas: relatedProposals.map((proposal) => ({
                ...comparisonProposal(proposal),
                temaPrincipal: proposal.temaPrincipal,
              })),
              concretion: {
                proposalCount: primaryProposals.length,
                withMeta: primaryProposals.filter((proposal) => proposal.hasMeta).length,
                withDeadline: primaryProposals.filter((proposal) => proposal.hasDeadline).length,
                withBudget: primaryProposals.filter((proposal) => proposal.hasBudget).length,
                withIndicators: primaryProposals.filter((proposal) => proposal.indicatorCount > 0).length,
              },
            }
          }),
        }
      }),
    }
  }
}
