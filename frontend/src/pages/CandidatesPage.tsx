import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/atoms/EmptyState'
import { Notice } from '../components/atoms/Notice'
import { CandidatePhoto } from '../components/atoms/CandidatePhoto'
import { CandidateStatusLabel } from '../components/atoms/CandidateStatusLabel'
import { api } from '../services/api'
import type { CandidateSummary } from '../types'

const cargoLabels: Record<string, string> = {
  PRESIDENTE: 'Presidente',
  VICEPRESIDENTE_1: 'Primera vicepresidencia',
  VICEPRESIDENTE_2: 'Segunda vicepresidencia',
}

export function CandidatesPage() {
  const [candidates, setCandidates] = useState<CandidateSummary[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.candidates(search, { signal: controller.signal })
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
  }, [search])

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
          setLoading(true)
          setError('')
          setSearch(event.target.value)
        }}
        placeholder="Nombre"
        maxLength={100}
      />
    </label>
    {loading && <p className="loading" role="status">Cargando candidatos…</p>}
    {error && <Notice tone="error">{error}</Notice>}
    {!loading && !error && candidates.length === 0 && <EmptyState
      title={search ? 'No hay resultados para la búsqueda' : 'Aún no hay candidatos cargados'}
      description={search ? 'Prueba con otro nombre.' : 'Los perfiles aparecerán aquí cuando se incorpore información al catálogo.'}
    />}
    {!loading && !error && candidates.length > 0 && <section className="phase-card-grid" aria-label="Catálogo de candidatos">
      {candidates.map((candidate) => <article className="phase-card" key={candidate.id}>
        <CandidatePhoto name={candidate.name} photoUrl={candidate.photoUrl} />
        <p className="eyebrow">{cargoLabels[candidate.cargo] ?? candidate.cargo}</p>
        <h2>{candidate.name}</h2>
        <p>{candidate.party.name}{candidate.party.siglas ? ` (${candidate.party.siglas})` : ''}</p>
        <CandidateStatusLabel status={candidate.estadoInscripcion} />
        <Link className="phase-button phase-button--outline" to={`/candidatos/${candidate.id}`}>Consultar perfil</Link>
      </article>)}
    </section>}
  </main>
}
