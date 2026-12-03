import { AppError } from '../errors.js'
import { CatalogRepository } from '../repositories/CatalogRepository.js'

export class ComparisonService {
  constructor(private readonly repository = new CatalogRepository()) {}

  async compare(partyIds: number[], topicIds: number[]) {
    const [parties, topics, proposals] = await Promise.all([
      this.repository.getComparisonParties(partyIds),
      this.repository.getComparisonTopics(topicIds),
      this.repository.getVerifiedProposals(partyIds, topicIds),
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
            return {
              party: { id: party.id, name: party.name, acronym: party.acronym },
              proposals: partyProposals.map((proposal) => ({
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
                plan: { period: proposal.period, pdfUrl: proposal.planUrl },
                source: proposal.source,
              })),
              concretion: {
                proposalCount: partyProposals.length,
                withMeta: partyProposals.filter((proposal) => proposal.hasMeta).length,
                withDeadline: partyProposals.filter((proposal) => proposal.hasDeadline).length,
                withBudget: partyProposals.filter((proposal) => proposal.hasBudget).length,
                withIndicators: partyProposals.filter((proposal) => proposal.indicatorCount > 0).length,
              },
            }
          }),
        }
      }),
    }
  }
}
