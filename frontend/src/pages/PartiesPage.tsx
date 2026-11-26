import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Notice } from '../components/atoms/Notice'
import { SourceList } from '../components/molecules/SourceList'
import { api } from '../services/api'
import {
  partyRegistrationStatuses,
  type PaginatedResponse,
  type PartyCatalogItem,
  type PartyRegistrationStatus,
  type PoliticalParty,
} from '../types'

const pageSize = 20
const statusLabels: Record<PartyRegistrationStatus, string> = {
  INSCRITO: 'Inscrito',
  EN_PROCESO: 'En proceso',
  CANCELADO: 'Cancelado',
  NO_VERIFICADO: 'No verificado',
  OTRO: 'Otro',
}

function partyStatusFromInput(value: string): PartyRegistrationStatus | '' {
  return partyRegistrationStatuses.find((status) => status === value) ?? ''
}

function activityFromInput(value: string): '' | 'true' | 'false' {
  return value === 'true' || value === 'false' ? value : ''
}

const emptyCatalog: PaginatedResponse<PartyCatalogItem> = {
  data: [],
  pagination: { page: 1, limit: pageSize, total: 0, totalPages: 0 },
}

export function PartiesPage() {
  const [catalog, setCatalog] = useState(emptyCatalog)
  const [search, setSearch] = useState('')
  const [registrationStatus, setRegistrationStatus] = useState<PartyRegistrationStatus | ''>('')
  const [activeFilter, setActiveFilter] = useState<'' | 'true' | 'false'>('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const filters = useMemo(() => ({
    page,
    limit: pageSize,
    search: search.trim() || undefined,
    estado_registro: registrationStatus || undefined,
    activo: activeFilter === '' ? undefined : activeFilter === 'true',
  }), [activeFilter, page, registrationStatus, search])

  useEffect(() => {
    const controller = new AbortController()
    api.parties(filters, { signal: controller.signal })
      .then(setCatalog)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'No fue posible cargar el catálogo de partidos.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [filters])

  function updateFilters(update: () => void) {
    setLoading(true)
    setError('')
    setPage(1)
    update()
  }

  function changePage(nextPage: number) {
    setLoading(true)
    setError('')
    setPage(nextPage)
  }

  return <main className="page-shell info-page">
    <section className="page-banner">
      <p className="eyebrow">ORGANIZACIONES POLÍTICAS</p>
      <h1>Partidos <em>políticos</em></h1>
      <p>Consulta la información de registro disponible en el catálogo, sin recomendaciones ni valoraciones.</p>
    </section>
    <div className="catalog-filters">
      <label className="catalog-filter"><span>Buscar por nombre o siglas</span>
        <input value={search} maxLength={500} onChange={(event) => updateFilters(() => setSearch(event.target.value))} placeholder="Nombre o siglas" />
      </label>
      <label className="catalog-filter"><span>Estado de registro</span>
        <select value={registrationStatus} onChange={(event) => updateFilters(() => setRegistrationStatus(partyStatusFromInput(event.target.value)))}>
          <option value="">Todos los estados</option>
          {partyRegistrationStatuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
        </select>
      </label>
      <label className="catalog-filter"><span>Actividad</span>
        <select value={activeFilter} onChange={(event) => updateFilters(() => setActiveFilter(activityFromInput(event.target.value)))}>
          <option value="">Todos</option>
          <option value="true">Activos</option>
          <option value="false">Inactivos</option>
        </select>
      </label>
    </div>
    <p className="catalog-count">{loading ? 'Cargando catálogo…' : `${catalog.pagination.total} partidos encontrados`}</p>
    {error && <Notice tone="error">{error}</Notice>}
    {(search || registrationStatus || activeFilter) && <button className="text-link filter-reset" type="button" onClick={() => updateFilters(() => { setSearch(''); setRegistrationStatus(''); setActiveFilter('') })}>Restablecer filtros</button>}
    {loading && <p className="loading">Cargando partidos políticos…</p>}
    {!loading && !error && catalog.data.length === 0 && <section className="empty-state">
      <span className="empty-icon">◌</span>
      <h2>{search || registrationStatus || activeFilter ? 'No hay resultados para estos filtros' : 'Aún no hay partidos registrados'}</h2>
      <p>{search || registrationStatus || activeFilter ? 'Prueba otros términos o restablece los filtros.' : 'Los partidos aparecerán aquí cuando haya información verificada en el catálogo.'}</p>
    </section>}
    {!loading && !error && catalog.data.length > 0 && <section className="candidate-grid party-grid" aria-label="Catálogo de partidos">
      {catalog.data.map((party) => <article className="candidate-card party-card" key={party.id}>
        <div className="candidate-avatar">{party.logoUrl ? <img src={party.logoUrl} alt="" /> : <span aria-hidden="true">◉</span>}</div>
        <p className="eyebrow">{party.acronym ?? 'PARTIDO POLÍTICO'}</p>
        <h2>{party.name}</h2>
        <p className="party-status">{statusLabels[party.registrationStatus]} · {party.active ? 'Activo' : 'Inactivo'}</p>
        <p className="candidate-bio">{party.description ?? 'Descripción no disponible.'}</p>
        <Link className="text-link" to={`/partidos/${party.id}`}>Consultar partido →</Link>
      </article>)}
    </section>}
    {!loading && !error && catalog.pagination.totalPages > 1 && <nav className="catalog-pagination" aria-label="Paginación del catálogo de partidos">
      <button className="button button--secondary" type="button" disabled={page <= 1} onClick={() => changePage(page - 1)}>Anterior</button>
      <span>Página {catalog.pagination.page} de {catalog.pagination.totalPages}</span>
      <button className="button button--secondary" type="button" disabled={page >= catalog.pagination.totalPages} onClick={() => changePage(page + 1)}>Siguiente</button>
    </nav>}
  </main>
}

export function PartyDetailPage() {
  const { id } = useParams()
  const partyId = id && /^\d+$/.test(id) && Number(id) > 0 ? Number(id) : undefined
  const [result, setResult] = useState<{ id: number; party?: PoliticalParty; error?: string } | null>(null)
  const matchingResult = result?.id === partyId ? result : null
  const party = matchingResult?.party
  const error = matchingResult?.error

  useEffect(() => {
    if (partyId === undefined) return
    const controller = new AbortController()
    api.party(partyId, { signal: controller.signal })
      .then((data) => setResult({ id: partyId, party: data }))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            id: partyId,
            error: cause instanceof Error ? cause.message : 'No fue posible cargar el partido.',
          })
        }
      })
    return () => controller.abort()
  }, [partyId])

  if (partyId === undefined) return <main className="page-shell"><Notice tone="error">El identificador del partido no es válido.</Notice><Link className="text-link" to="/partidos">Volver al catálogo</Link></main>
  if (error) return <main className="page-shell"><Notice tone="error">{error}</Notice><Link className="text-link" to="/partidos">Volver al catálogo</Link></main>
  if (!party) return <main className="page-shell"><p className="loading">Cargando partido…</p></main>

  return <main className="page-shell">
    <Link className="back-link" to="/partidos">← Volver a partidos</Link>
    <header className="profile-header">
      <p className="eyebrow">{party.acronym ?? 'PARTIDO POLÍTICO'}</p>
      <h1>{party.name}</h1>
      <p>{party.registrationStatus ? statusLabels[party.registrationStatus] : 'Estado de registro no disponible'} · {party.active === false ? 'Inactivo' : 'Activo'}</p>
    </header>
    <section className="content-card">
      <h2>Información general</h2>
      <p>{party.description ?? 'Descripción no disponible.'}</p>
      {party.website && <p><a className="text-link" href={party.website} target="_blank" rel="noreferrer">Sitio web oficial ↗</a></p>}
      <h3>Fuentes vinculadas</h3>
      <SourceList sources={party.sources ?? []} />
    </section>
  </main>
}
