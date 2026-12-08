import { useEffect, useMemo, useState } from 'react'
import { ComparisonAvailability } from '../components/molecules/ComparisonAvailability'
import { Notice } from '../components/atoms/Notice'
import { VerificationLabel } from '../components/atoms/VerificationLabel'
import { PlanPdfLink } from '../components/molecules/PlanPdfLink'
import { api } from '../services/api'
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
  const [selectedPartyIds, setSelectedPartyIds] = useState<number[]>([])
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([])
  const [result, setResult] = useState<ComparisonResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [comparing, setComparing] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([api.allParties({ signal: controller.signal }), api.topics({ signal: controller.signal })])
      .then(async ([partyList, topicList]) => {
        const plans = await Promise.all(partyList.map(async (party) => {
          const response = await api.partyPlan(party.id, {}, { signal: controller.signal })
          return response.plan_cargado ? party.id : null
        }))
        if (controller.signal.aborted) return
        setParties(partyList.sort((a, b) => a.name.localeCompare(b.name, 'es')))
        setTopics(topicList)
        setLoadedPartyIds(plans.filter((id): id is number => id !== null))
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
    setSelectedPartyIds((current) => {
      if (current.includes(partyId)) return current.filter((id) => id !== partyId)
      return current.length < 3 ? [...current, partyId] : current
    })
  }

  function toggleTopic(topicId: number) {
    setError('')
    setResult(null)
    setSelectedTopicIds((current) => current.includes(topicId)
      ? current.filter((id) => id !== topicId)
      : [...current, topicId])
  }

  async function compare() {
    setError('')
    setResult(null)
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
      : <ComparisonAvailability loadedPlanCount={eligibleParties.length}>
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
      </ComparisonAvailability>}
    {result && <section className="phase-comparison-results" aria-live="polite">
      <h2>Resultados documentales</h2>
      {result.topics.map((topic) => <section className="phase-comparison-topic" key={topic.id}>
        <h3>{topic.name}</h3>
        <div className="phase-comparison-grid">
          {topic.parties.map((party) => <article className="phase-comparison-column" key={party.party.id}>
            <h4>{party.party.name}</h4>
            <dl className="comparison-concretion">
              <dt>Propuestas con este tema principal</dt><dd>{party.concretion.proposalCount}</dd>
              <dt>Con meta</dt><dd>{party.concretion.withMeta}</dd>
              <dt>Con plazo</dt><dd>{party.concretion.withDeadline}</dd>
              <dt>Con presupuesto</dt><dd>{party.concretion.withBudget}</dd>
              <dt>Con indicadores</dt><dd>{party.concretion.withIndicators}</dd>
            </dl>
            {party.excludedUnverifiedCount > 0 && <p>{party.excludedUnverifiedCount} propuestas no verificadas excluidas.</p>}
            {party.proposals.length === 0
              ? <p className="phase-empty-message">Sin propuestas verificadas cargadas con este tema principal</p>
              : party.proposals.map((proposal) => <ComparisonProposal key={proposal.id} proposal={proposal} />)}
            {party.relacionadas.length > 0 && <section className="comparison-related">
              <h5>También relacionadas</h5>
              {party.relacionadas.map((proposal) => (
                <ComparisonRelatedProposal key={proposal.id} proposal={proposal} />
              ))}
            </section>}
          </article>)}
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
    <p>Plazo: {proposal.hasDeadline ? 'Registrado' : 'Sin información registrada'} · Presupuesto: {proposal.hasBudget ? 'Registrado' : 'Sin información registrada'}</p>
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
