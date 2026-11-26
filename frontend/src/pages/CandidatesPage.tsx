import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../services/api'
import type { Candidacy } from '../types'
import { Notice } from '../components/atoms/Notice'

export function CandidatesPage() {
  const [candidates, setCandidates] = useState<Candidacy[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.candidates(search, { signal: controller.signal })
      .then((data) => setCandidates(data))
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [search])

  return <main className="page-shell">
    <div className="page-heading"><p className="eyebrow">CATÁLOGO PÚBLICO</p><h1>Candidaturas</h1><p>Consulta las participaciones electorales incorporadas al catálogo documental validado.</p></div>
    <label className="search-field"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => { setLoading(true); setError(''); setSearch(event.target.value) }} placeholder="Buscar por nombre" aria-label="Buscar candidatos por nombre" /></label>
    {loading && <p className="loading">Cargando información del catálogo…</p>}
    {error && <Notice tone="error">{error}</Notice>}
    {!loading && !error && candidates.length === 0 && <section className="empty-state"><span className="empty-icon">◌</span><h2>{search ? 'No encontramos coincidencias' : 'El catálogo aún no tiene registros'}</h2><p>{search ? 'Prueba con otro nombre.' : 'Las candidaturas aparecerán aquí cuando se incorpore un corpus verificado. No mostramos ejemplos como si fueran datos reales.'}</p><Link className="text-link" to="/comparar">Conoce cómo funciona el comparador →</Link></section>}
    {!loading && !error && candidates.length > 0 && <div className="candidate-grid">{candidates.map((candidate) => <article className="candidate-card" key={candidate.id}>
      <div className="candidate-avatar">{candidate.photoUrl ? <img src={candidate.photoUrl} alt="" /> : <span aria-hidden="true">◉</span>}</div>
      <p className="eyebrow">CANDIDATURA · {candidate.election.name}</p><h2>{candidate.fullName}</h2><p className="candidate-party">{candidate.party.name} · {candidate.cargoPostulado}</p>
      <p className="candidate-bio">{candidate.biography ?? 'Dato no disponible.'}</p><Link className="text-link" to={`/candidatos/${candidate.id}`}>Consultar perfil →</Link>
    </article>)}</div>}
  </main>
}
