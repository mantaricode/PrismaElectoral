import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/atoms/EmptyState'
import { Notice } from '../components/atoms/Notice'
import { CandidatePhoto } from '../components/atoms/CandidatePhoto'
import { api } from '../services/api'
import type { CandidateSummary } from '../types'
import { filterCandidates, paginateItems } from '../utils/candidateCatalog'

const pageSize = 12
const cargoLabels: Record<CandidateSummary['cargo'], string> = {
  PRESIDENTE: 'Presidente',
  VICEPRESIDENTE_1: 'Primera vicepresidencia',
  VICEPRESIDENTE_2: 'Segunda vicepresidencia',
}

export function CandidatesPage() {
  const [candidates, setCandidates] = useState<CandidateSummary[]>([])
  const [search, setSearch] = useState('')
  const [partyId, setPartyId] = useState('')
  const [cargo, setCargo] = useState<CandidateSummary['cargo'] | ''>('')
  const [currentPage, setCurrentPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.candidates('', { signal: controller.signal })
      .then(setCandidates)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'No fue posible cargar el catálogo de candidatos.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  const parties = useMemo(() => {
    const partyNames = new Map<number, string>()
    candidates.forEach((candidate) => partyNames.set(candidate.party.id, candidate.party.name))
    return Array.from(partyNames, ([id, name]) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name, 'es'))
  }, [candidates])
  const filteredCandidates = useMemo(() => filterCandidates(candidates, {
    search,
    partyId: partyId ? Number(partyId) : null,
    cargo,
  }), [candidates, cargo, partyId, search])
  const totalPages = Math.ceil(filteredCandidates.length / pageSize)
  const visibleCandidates = paginateItems(filteredCandidates, currentPage, pageSize)
  const hasFilters = Boolean(search.trim() || partyId || cargo)

  return <main className="page-shell phase-page">
    <header className="page-heading">
      <p className="eyebrow">FÓRMULAS PRESIDENCIALES</p>
      <h1>Candidatos</h1>
      <p>Consulta los perfiles individuales de las fórmulas presidenciales y las fuentes de sus datos.</p>
    </header>
    <label className="phase-search">
      <span>Buscar candidato</span>
      <input
        value={search}
        onChange={(event) => {
          setSearch(event.target.value)
          setCurrentPage(1)
        }}
        placeholder="Nombre"
        maxLength={100}
      />
    </label>
    <div className="phase-filters candidate-filters">
      <label>
        <span>Filtrar por partido político</span>
        <select value={partyId} onChange={(event) => {
          setPartyId(event.target.value)
          setCurrentPage(1)
        }}>
          <option value="">Todos los partidos</option>
          {parties.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}
        </select>
      </label>
      <label>
        <span>Filtrar por cargo</span>
        <select value={cargo} onChange={(event) => {
          setCargo(event.target.value as CandidateSummary['cargo'] | '')
          setCurrentPage(1)
        }}>
          <option value="">Todos los cargos</option>
          {Object.entries(cargoLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    {loading && <p className="loading" role="status">Cargando candidatos…</p>}
    {error && <Notice tone="error">{error}</Notice>}
    {!loading && !error && <p className="phase-count" aria-live="polite">{filteredCandidates.length} candidatos</p>}
    {!loading && !error && candidates.length === 0 && <EmptyState
      title="Aún no hay candidatos cargados"
      description="Los perfiles aparecerán aquí cuando se incorpore información al catálogo."
    />}
    {!loading && !error && candidates.length > 0 && filteredCandidates.length === 0 && <EmptyState
      title="No hay resultados con esos filtros"
      description={hasFilters ? 'Prueba con otro nombre, partido político o cargo.' : 'No hay candidatos disponibles.'}
    />}
    {!loading && !error && visibleCandidates.length > 0 && <section className="phase-card-grid candidate-card-grid" aria-label="Catálogo de candidatos">
      {visibleCandidates.map((candidate) => <article className="phase-card candidate-card" key={candidate.id}>
        <CandidatePhoto name={candidate.name} photoUrl={candidate.photoUrl} />
        <p className="candidate-role-label">{cargoLabels[candidate.cargo] ?? candidate.cargo}</p>
        <h2>{candidate.name}</h2>
        <p className="candidate-card__party">{candidate.party.name}{candidate.party.siglas ? ` (${candidate.party.siglas})` : ''}</p>
        <Link className="phase-button phase-button--outline" to={`/candidatos/${candidate.id}`}>Consultar perfil</Link>
      </article>)}
    </section>}
    {!loading && !error && totalPages > 1 && <nav className="phase-pagination" aria-label="Paginación de candidatos">
      <button className="phase-button phase-button--outline" type="button" disabled={currentPage <= 1} onClick={() => {
        setCurrentPage((page) => page - 1)
      }}>Anterior</button>
      <span>Página {currentPage} de {totalPages}</span>
      <button className="phase-button phase-button--outline" type="button" disabled={currentPage >= totalPages} onClick={() => {
        setCurrentPage((page) => page + 1)
      }}>Siguiente</button>
    </nav>}
  </main>
}
