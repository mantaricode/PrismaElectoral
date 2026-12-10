import { useEffect, useMemo, useState } from 'react'
import { ComparisonAvailability } from '../components/molecules/ComparisonAvailability'
import { PlanCoverageNotice } from '../components/molecules/PlanCoverageNotice'
import { Notice } from '../components/atoms/Notice'
import { VerificationLabel } from '../components/atoms/VerificationLabel'
import { PlanPdfLink } from '../components/molecules/PlanPdfLink'
import { ComparisonMetrics } from '../components/molecules/ComparisonMetrics'
import { ComparisonMethodNotes } from '../components/molecules/ComparisonMethodNotes'
import { ProposalListControls } from '../components/molecules/ProposalListControls'
import { api } from '../services/api'
import { nextProposalLimit, PROPOSALS_PAGE_SIZE, sortProposalsByPdfPage } from '../utils/proposals'
import type {
  ComparisonResult,
  PartyComparisonProposal,
  PartyComparisonRelatedProposal,
  PartySummary,
  Topic,
} from '../types'

export function ComparePage() {
  const [parties, setParties] = useState<PartySummary[]>([])
  const [topics, setTopics] = useState<Topic[]>([])
  const [loadedPartyIds, setLoadedPartyIds] = useState<number[]>([])
  const [coverage, setCoverage] = useState<{ loadedPlanCount: number; totalPartyCount: number } | null>(null)
  const [selectedPartyIds, setSelectedPartyIds] = useState<number[]>([])
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([])
  const [result, setResult] = useState<ComparisonResult | null>(null)
  const [visibleProposalCounts, setVisibleProposalCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [comparing, setComparing] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([api.partyPlanCoverage({ signal: controller.signal }), api.topics({ signal: controller.signal })])
      .then(([planCoverage, topicList]) => {
        if (controller.signal.aborted) return
        setParties(planCoverage.parties.sort((a, b) => a.name.localeCompare(b.name, 'es')))
        setTopics(topicList)
        setLoadedPartyIds(planCoverage.loadedPartyIds)
        setCoverage({
          loadedPlanCount: planCoverage.loadedPlanCount,
          totalPartyCount: planCoverage.totalPartyCount,
        })
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'No fue posible cargar partidos y temas.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  const eligibleParties = useMemo(
    () => parties.filter((party) => loadedPartyIds.includes(party.id)),
    [loadedPartyIds, parties],
  )

  function toggleParty(partyId: number) {
    setError('')
    setResult(null)
    setVisibleProposalCounts({})
    setSelectedPartyIds((current) => {
      if (current.includes(partyId)) return current.filter((id) => id !== partyId)
      return current.length < 3 ? [...current, partyId] : current
    })
  }

  function toggleTopic(topicId: number) {
    setError('')
    setResult(null)
    setVisibleProposalCounts({})
    setSelectedTopicIds((current) => current.includes(topicId)
      ? current.filter((id) => id !== topicId)
      : [...current, topicId])
  }

  async function compare() {
    setError('')
    setResult(null)
    setVisibleProposalCounts({})
    if (selectedPartyIds.length < 2 || selectedPartyIds.length > 3) {
      setError('Selecciona 2 o 3 partidos con plan cargado.')
      return
    }
    if (selectedTopicIds.length === 0) {
      setError('Selecciona al menos un tema del catálogo.')
      return
    }
    setComparing(true)
    try {
      setResult(await api.compareParties(selectedPartyIds, selectedTopicIds))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible cargar la comparación documental.')
    } finally {
      setComparing(false)
    }
  }

  return <main className="page-shell phase-page">
    <header className="page-heading">
      <p className="eyebrow">COMPARADOR DOCUMENTAL</p>
      <h1>Comparación por temas</h1>
      <p>Consulta en paralelo propuestas verificadas y los datos registrados en cada plan, sin puntajes ni jerarquías.</p>
    </header>
    {error && <Notice tone="error">{error}</Notice>}
    {loading
      ? <p className="loading" role="status">Cargando partidos y temas…</p>
      : <>
        {coverage && <PlanCoverageNotice {...coverage} />}
        <ComparisonAvailability loadedPlanCount={eligibleParties.length}>
        <section className="comparison-selector">
          <fieldset>
            <legend>Selecciona 2 o 3 partidos con plan cargado</legend>
            <div className="phase-check-grid">
              {eligibleParties.map((party) => <label className="phase-check-card" key={party.id}>
                <input
                  type="checkbox"
                  checked={selectedPartyIds.includes(party.id)}
                  disabled={!selectedPartyIds.includes(party.id) && selectedPartyIds.length === 3}
                  onChange={() => toggleParty(party.id)}
                />
                <span>{party.name}{party.acronym ? ` (${party.acronym})` : ''}</span>
              </label>)}
            </div>
          </fieldset>
          <fieldset>
            <legend>Selecciona uno o más temas</legend>
            <div className="phase-check-grid">
              {topics.map((topic) => <label className="phase-check-card" key={topic.id}>
                <input
                  type="checkbox"
                  checked={selectedTopicIds.includes(topic.id)}
                  onChange={() => toggleTopic(topic.id)}
                />
                <span>{topic.name}<small>{topic.dimension}</small></span>
              </label>)}
            </div>
          </fieldset>
          <button
            className="phase-button phase-button--primary"
            type="button"
            disabled={comparing || selectedPartyIds.length < 2 || selectedTopicIds.length < 1}
            onClick={() => void compare()}
          >{comparing ? 'Cargando comparación…' : 'Comparar propuestas'}</button>
        </section>
        </ComparisonAvailability>
      </>}
    {result && <section className="phase-comparison-results" aria-live="polite">
      <h2>Resultados documentales</h2>
      <ComparisonMethodNotes />
      {result.topics.map((topic) => <section className="phase-comparison-topic" key={topic.id}>
        <h3>{topic.name}</h3>
        <div className="phase-comparison-grid">
          {topic.parties.map((party) => {
            const primaryProposals = sortProposalsByPdfPage(party.proposals)
            const primaryKey = `${topic.id}:${party.party.id}:primary`
            const primaryLimit = Math.min(
              visibleProposalCounts[primaryKey] ?? PROPOSALS_PAGE_SIZE,
              primaryProposals.length,
            )
            const relatedProposals = sortProposalsByPdfPage(party.relacionadas)
            const relatedKey = `${topic.id}:${party.party.id}:related`
            const relatedLimit = Math.min(
              visibleProposalCounts[relatedKey] ?? PROPOSALS_PAGE_SIZE,
              relatedProposals.length,
            )
            return <article className="phase-comparison-column" key={party.party.id}>
              <h4>{party.party.name}</h4>
              <ComparisonMetrics concretion={party.concretion} />
              {party.excludedUnverifiedCount > 0 && <p>{party.excludedUnverifiedCount} propuestas no verificadas excluidas.</p>}
              <ProposalListControls
                visibleCount={primaryLimit}
                totalCount={party.total}
                availableCount={primaryProposals.length}
                onShowMore={() => setVisibleProposalCounts((current) => ({
                  ...current,
                  [primaryKey]: nextProposalLimit(primaryLimit, primaryProposals.length),
                }))}
              />
              {primaryProposals.length === 0
                ? <p className="phase-empty-message">Sin propuestas verificadas cargadas con este tema principal</p>
                : primaryProposals.slice(0, primaryLimit).map((proposal) => (
                  <ComparisonProposal key={proposal.id} proposal={proposal} />
                ))}
              {relatedProposals.length > 0 && <section className="comparison-related">
                <h5>También relacionadas</h5>
                <ProposalListControls
                  visibleCount={relatedLimit}
                  totalCount={relatedProposals.length}
                  label="propuestas relacionadas"
                  onShowMore={() => setVisibleProposalCounts((current) => ({
                    ...current,
                    [relatedKey]: nextProposalLimit(relatedLimit, relatedProposals.length),
                  }))}
                />
                {relatedProposals.slice(0, relatedLimit).map((proposal) => (
                  <ComparisonRelatedProposal key={proposal.id} proposal={proposal} />
                ))}
              </section>}
            </article>
          })}
        </div>
      </section>)}
    </section>}
  </main>
}

function ComparisonProposal({ proposal }: { proposal: PartyComparisonProposal }) {
  return <article className="comparison-proposal-card">
    <VerificationLabel method={proposal.verificacion} />
    <h5>{proposal.title}</h5>
    <p>{proposal.summary}</p>
    {proposal.metaText && <p><strong>Meta:</strong> {proposal.metaText}</p>}
    <p>Plazo: {proposal.hasDeadline ? 'consta en la cita' : 'No consta en la cita'} · Presupuesto: {proposal.hasBudget ? 'consta en la cita' : 'No consta en la cita'}</p>
    <p>Indicadores: {proposal.indicatorCount}</p>
    <details>
      <summary>Ver cita del plan</summary>
      <blockquote>{proposal.citation}</blockquote>
    </details>
    <PlanPdfLink planId={proposal.plan.planId} page={proposal.pdfStartPage} />
  </article>
}

function ComparisonRelatedProposal({ proposal }: { proposal: PartyComparisonRelatedProposal }) {
  return <article className="comparison-proposal-card">
    <VerificationLabel method={proposal.verificacion} />
    <p><strong>Tema principal:</strong> {proposal.temaPrincipal?.nombre ?? 'Sin información registrada'}</p>
    <h5>{proposal.title}</h5>
    <p>{proposal.summary}</p>
    <details>
      <summary>Ver cita del plan</summary>
      <blockquote>{proposal.citation}</blockquote>
    </details>
    <PlanPdfLink planId={proposal.plan.planId} page={proposal.pdfStartPage} />
  </article>
}
