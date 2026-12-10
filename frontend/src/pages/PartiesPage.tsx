import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState } from '../components/atoms/EmptyState'
import { Notice } from '../components/atoms/Notice'
import { CandidatePhoto } from '../components/atoms/CandidatePhoto'
import { PlanProposalCard } from '../components/molecules/PlanProposalCard'
import { PartyCardDescription } from '../components/molecules/PartyCardDescription'
import { PartyDetailHeading } from '../components/molecules/PartyDetailHeading'
import { PartyHistorySection } from '../components/molecules/PartyHistorySection'
import { PartyWikipediaNotice } from '../components/molecules/PartyWikipediaNotice'
import { PlanCoverageNotice } from '../components/molecules/PlanCoverageNotice'
import { api } from '../services/api'
import {
  getProposalPageCount,
  getProposalsPage,
  sortProposalsByPdfPage,
} from '../utils/proposals'
import type {
  OrganizationMember,
  PartyCargo,
  PartyDetail,
  PartyPlanResponse,
  PartySummary,
  Topic,
  TopicDimension,
} from '../types'

const noInformation = 'Sin información registrada'
const pageSize = 20
const emptyTopics: Topic[] = []
const emptyMembers: OrganizationMember[] = []
const dimensions: TopicDimension[] = ['SOCIAL', 'ECONOMICA', 'INSTITUCIONAL', 'AMBIENTAL']
const cargos: Array<{ value: PartyCargo; label: string }> = [
  { value: 'PRESIDENTE', label: 'Presidente' },
  { value: 'VICEPRESIDENTE_1', label: 'Primera vicepresidencia' },
  { value: 'VICEPRESIDENTE_2', label: 'Segunda vicepresidencia' },
  { value: 'SENADOR', label: 'Senador' },
  { value: 'DIPUTADO', label: 'Diputado' },
  { value: 'PARLAMENTARIO_ANDINO', label: 'Parlamento Andino' },
]

type PartyTab = 'history' | 'plan' | 'organization'

function partyListUrl(page: number, search: string) {
  return { page, limit: pageSize, search: search.trim() || undefined }
}

export function PartiesPage() {
  const [parties, setParties] = useState<PartySummary[]>([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [coverage, setCoverage] = useState<{ loadedPlanCount: number; totalPartyCount: number } | null>(null)
  const [coverageError, setCoverageError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.parties(partyListUrl(page, search), { signal: controller.signal })
      .then((response) => {
        setParties([...response.data].sort((a, b) => a.name.localeCompare(b.name, 'es')))
        setTotal(response.pagination.total)
        setTotalPages(response.pagination.totalPages)
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'No fue posible cargar el catálogo de partidos.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [page, search])

  useEffect(() => {
    const controller = new AbortController()
    api.partyPlanCoverage({ signal: controller.signal })
      .then((planCoverage) => {
        setCoverage({
          loadedPlanCount: planCoverage.loadedPlanCount,
          totalPartyCount: planCoverage.totalPartyCount,
        })
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setCoverageError(cause instanceof Error ? cause.message : 'No fue posible cargar la cobertura de planes.')
        }
      })
    return () => controller.abort()
  }, [])

  return <main className="page-shell phase-page">
    <header className="page-heading">
      <p className="eyebrow">ORGANIZACIONES POLÍTICAS</p>
      <h1>Partidos</h1>
      <p>Consulta la información disponible de cada organización política, sus propuestas y sus listas.</p>
    </header>
    <label className="phase-search">
      <span>Buscar por nombre o siglas</span>
      <input
        value={search}
        onChange={(event) => {
          setLoading(true)
          setError('')
          setSearch(event.target.value)
          setPage(1)
        }}
        placeholder="Nombre o siglas"
        maxLength={100}
      />
    </label>
    <p className="phase-count" aria-live="polite">{loading ? 'Cargando catálogo…' : `${total} partidos`}</p>
    {coverage && <PlanCoverageNotice {...coverage} />}
    {error && <Notice tone="error">{error}</Notice>}
    {coverageError && <Notice tone="error">{coverageError}</Notice>}
    {loading && <p className="loading" role="status">Cargando partidos…</p>}
    {!loading && !error && parties.length === 0 && <EmptyState
      title={search ? 'No hay resultados para la búsqueda' : 'Aún no hay partidos cargados'}
      description={search ? 'Prueba con otro nombre o sigla.' : 'Las organizaciones aparecerán aquí cuando se incorpore información al catálogo.'}
    />}
    {!loading && !error && parties.length > 0 && <section className="phase-card-grid party-catalog-grid" aria-label="Catálogo de partidos">
      {parties.map((party) => <article className="phase-card party-catalog-card" key={party.id}>
        <div className="phase-card__portrait">
          {party.logoUrl ? <img src={party.logoUrl} alt={`Logo de ${party.name}`} /> : <span aria-hidden="true">Sin logo</span>}
        </div>
        <h2>{party.name}</h2>
        <p className="phase-acronym">{party.acronym ?? noInformation}</p>
        <PartyCardDescription party={party} />
        <Link className="phase-button phase-button--outline" to={`/partidos/${party.id}`}>Consultar</Link>
      </article>)}
    </section>}
    {!loading && !error && totalPages > 1 && <nav className="phase-pagination" aria-label="Paginación de partidos">
      <button className="phase-button phase-button--outline" type="button" disabled={page <= 1} onClick={() => {
        setLoading(true); setError(''); setPage((current) => current - 1)
      }}>Anterior</button>
      <span>Página {page} de {totalPages}</span>
      <button className="phase-button phase-button--outline" type="button" disabled={page >= totalPages} onClick={() => {
        setLoading(true); setError(''); setPage((current) => current + 1)
      }}>Siguiente</button>
    </nav>}
  </main>
}

export function PartyDetailPage() {
  const { id } = useParams()
  const partyId = id && /^\d+$/.test(id) && Number(id) > 0 ? Number(id) : undefined
  const [loadResult, setLoadResult] = useState<{
    id: number
    party?: PartyDetail
    planResult?: PartyPlanResponse
    topics?: Topic[]
    members?: OrganizationMember[]
    error?: string
  } | null>(null)
  const [activeTab, setActiveTab] = useState<PartyTab>('history')
  const [dimension, setDimension] = useState<TopicDimension | ''>('')
  const [topicId, setTopicId] = useState('')
  const [proposalPage, setProposalPage] = useState(1)
  const [cargo, setCargo] = useState<PartyCargo | ''>('')
  const [districtId, setDistrictId] = useState('')
  const [coverage, setCoverage] = useState<{ loadedPlanCount: number; totalPartyCount: number } | null>(null)
  const matchingResult = loadResult?.id === partyId ? loadResult : null
  const party = matchingResult?.party ?? null
  const planResult = matchingResult?.planResult ?? null
  const topics = matchingResult?.topics ?? emptyTopics
  const members = matchingResult?.members ?? emptyMembers
  const loading = partyId !== undefined && matchingResult === null
  const error = matchingResult?.error ?? ''

  useEffect(() => {
    if (partyId === undefined) return
    const controller = new AbortController()
    Promise.all([
      api.party(partyId, { signal: controller.signal }),
      api.partyPlan(partyId, {}, { signal: controller.signal }),
      api.topics({ signal: controller.signal }),
      api.organization(partyId, {}, { signal: controller.signal }),
      api.partyPlanCoverage({ signal: controller.signal }),
    ])
      .then(([partyResult, plan, topicList, organization, planCoverage]) => {
        setLoadResult({
          id: partyId,
          party: partyResult,
          planResult: plan,
          topics: topicList,
          members: organization,
        })
        setCoverage({
          loadedPlanCount: planCoverage.loadedPlanCount,
          totalPartyCount: planCoverage.totalPartyCount,
        })
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoadResult({
            id: partyId,
            error: cause instanceof Error ? cause.message : 'No fue posible cargar la ficha del partido.',
          })
        }
      })
    return () => controller.abort()
  }, [partyId])

  const availableTopics = useMemo(
    () => topics.filter((topic) => !dimension || topic.dimension === dimension),
    [dimension, topics],
  )
  const plan = planResult?.plan ?? null
  const proposals = useMemo(() => plan?.proposals.filter((proposal) => (
    (!dimension || proposal.topics.some((topic) => topic.dimension === dimension)) &&
    (!topicId || proposal.topics.some((topic) => topic.id === Number(topicId)))
  )) ?? [], [dimension, plan, topicId])
  const orderedProposals = useMemo(
    () => sortProposalsByPdfPage(proposals),
    [proposals],
  )
  const proposalPageCount = getProposalPageCount(orderedProposals.length)
  const visibleProposals = getProposalsPage(orderedProposals, proposalPage)
  const districts = useMemo(() => {
    const seen = new Map<number, string>()
    for (const member of members) seen.set(member.district.id, member.district.name)
    return Array.from(seen, ([district, name]) => ({ id: district, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  }, [members])
  const visibleMembers = members.filter((member) => (
    (!cargo || member.cargo === cargo) &&
    (!districtId || member.district.id === Number(districtId))
  ))

  useEffect(() => {
    setProposalPage(1)
  }, [partyId])

  if (partyId === undefined) return <main className="page-shell"><Notice tone="error">El identificador del partido no es válido.</Notice><Link to="/partidos">Volver a partidos</Link></main>
  if (loading) return <main className="page-shell"><p className="loading" role="status">Cargando partido…</p></main>
  if (error || !party) return <main className="page-shell"><Notice tone="error">{error || 'No se encontró el partido.'}</Notice><Link to="/partidos">Volver a partidos</Link></main>

  return <main className="page-shell phase-page">
    <Link className="back-link" to="/partidos">← Volver a partidos</Link>
    <PartyDetailHeading party={party} />
    {coverage && <PlanCoverageNotice {...coverage} />}
    <div className="phase-tabs" role="tablist" aria-label="Secciones de la ficha del partido">
      {([
        ['history', 'Historia e ideología'],
        ['plan', 'Plan de gobierno'],
        ['organization', 'Candidatos y organización'],
      ] as const).map(([tab, label]) => <button
        key={tab}
        id={`party-tab-${tab}`}
        type="button"
        role="tab"
        aria-selected={activeTab === tab}
        aria-controls="party-tab-panel"
        className={activeTab === tab ? 'is-active' : ''}
        onClick={() => setActiveTab(tab)}
      >{label}</button>)}
    </div>
    <section id="party-tab-panel" className="phase-panel" role="tabpanel" aria-labelledby={`party-tab-${activeTab}`}>
      {activeTab === 'history' && <>
        <h2>Historia e ideología</h2>
        <PartyWikipediaNotice />
        <PartyHistorySection party={party} />
        {party.ideology.source && <p>
          Fuente: {party.ideology.source.name}{' '}
          <a href={party.ideology.source.url} target="_blank" rel="noopener noreferrer">Consultar fuente ↗</a>
        </p>}
        <h3>Fuentes vinculadas</h3>
        {party.sources.length === 0
          ? <p>{noInformation}</p>
          : <ul>{party.sources.map((item, index) => <li key={`${item.title}-${index}`}>
            <a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a> · {item.source.name}
          </li>)}</ul>}
      </>}
      {activeTab === 'plan' && <>
        <h2>Plan de gobierno</h2>
        {!planResult?.plan_cargado || !plan
          ? <p>Plan de gobierno aún no cargado</p>
          : <>
            <p><strong>Periodo:</strong> {plan.period}</p>
            <div className="phase-filters">
              <label>
                <span>Filtrar por dimensión</span>
                <select value={dimension} onChange={(event) => {
                  setDimension(event.target.value as TopicDimension | '')
                  setTopicId('')
                  setProposalPage(1)
                }}>
                  <option value="">Todas las dimensiones</option>
                  {dimensions.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label>
                <span>Filtrar por tema</span>
                <select value={topicId} onChange={(event) => {
                  setTopicId(event.target.value)
                  setProposalPage(1)
                }}>
                  <option value="">Todos los temas</option>
                  {availableTopics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
                </select>
              </label>
            </div>
            <div className="phase-proposal-controls">
              <p className="phase-count" aria-live="polite">
                Mostrando {visibleProposals.length} de {orderedProposals.length} propuestas
              </p>
            </div>
            {orderedProposals.length === 0
              ? <EmptyState title="No hay propuestas para estos filtros" description="Cambia la dimensión o el tema seleccionado." />
              : <div className="phase-proposal-list">{visibleProposals.map((proposal) => <PlanProposalCard
                key={proposal.id}
                proposal={proposal}
                planId={plan.id}
              />)}</div>}
            {proposalPageCount > 1 && <nav className="phase-pagination" aria-label="Paginación de propuestas">
              <button
                className="phase-button phase-button--outline"
                type="button"
                disabled={proposalPage === 1}
                onClick={() => setProposalPage((current) => Math.max(1, current - 1))}
              >Anterior</button>
              <span>Página {proposalPage} de {proposalPageCount}</span>
              <button
                className="phase-button phase-button--outline"
                type="button"
                disabled={proposalPage === proposalPageCount}
                onClick={() => setProposalPage((current) => Math.min(proposalPageCount, current + 1))}
              >Siguiente</button>
            </nav>}
          </>}
      </>}
      {activeTab === 'organization' && <>
        <h2>Candidatos y organización</h2>
        <div className="phase-filters">
          <label>
            <span>Filtrar por cargo</span>
            <select value={cargo} onChange={(event) => setCargo(event.target.value as PartyCargo | '')}>
              <option value="">Todos los cargos</option>
              {cargos.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label>
            <span>Filtrar por distrito</span>
            <select value={districtId} onChange={(event) => setDistrictId(event.target.value)}>
              <option value="">Todos los distritos</option>
              {districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}
            </select>
          </label>
        </div>
        {visibleMembers.length === 0
          ? <p>No hay candidatos ni integrantes de organización cargados para estos filtros.</p>
          : <div className="phase-card-grid">{visibleMembers.map((member) => <article className="phase-card" key={member.candidateId}>
            <CandidatePhoto name={member.name} photoUrl={member.photoUrl} />
            <h3>{member.name}</h3>
            <p>{cargos.find((item) => item.value === member.cargo)?.label ?? member.cargo}</p>
            <p>Número de lista: {member.listNumber}</p>
            <p>Distrito: {member.district.name}</p>
            {member.externalBiographyUrl
              ? <a href={member.externalBiographyUrl} target="_blank" rel="noopener noreferrer">Consultar hoja de vida externa ↗</a>
              : <p>{noInformation}</p>}
          </article>)}</div>}
      </>}
    </section>
  </main>
}
