import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../components/atoms/Notice'
import { api } from '../services/api'
import type { Source } from '../types'

export function SourcesPage() {
  const [sources, setSources] = useState<Source[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadSources() {
      try {
        const candidates = await api.candidates()
        const profiles = await Promise.all(candidates.map((candidate) => api.candidate(candidate.id)))
        const allSources = profiles.flatMap((profile) => [
          ...(profile.sources ?? []),
          ...(profile.party?.sources ?? []),
          ...profile.plans.flatMap((plan) => plan.sources),
          ...profile.proposals.flatMap((proposal) => proposal.sources),
          ...profile.antecedents.flatMap((entry) => entry.sources),
        ])
        const uniqueSources = [...new Map(allSources.map((source) => [source.id, source])).values()]
        if (active) setSources(uniqueSources)
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'No fue posible cargar las fuentes.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadSources()
    return () => { active = false }
  }, [])

  const filteredSources = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return sources
    return sources.filter((source) => `${source.title} ${source.issuingOrganization ?? ''} ${source.sourceType}`.toLocaleLowerCase().includes(query))
  }, [search, sources])

  return <main className="page-shell info-page">
    <section className="page-banner"><p className="eyebrow">FUENTES OFICIALES</p><h1>Nuestras <em>fuentes</em></h1><p>La información disponible proviene de documentos públicos y referencias verificables.</p></section>
    <section className="source-summary">
      <article><span className="feature-icon">▤</span><div><strong>{loading ? '…' : sources.length}</strong><p>Fuentes registradas en el catálogo</p></div></article>
      <article><span className="feature-icon">⬡</span><div><strong>Verificables</strong><p>Revisa los documentos originales</p></div></article>
      <article><span className="feature-icon">↻</span><div><strong>Actualizadas</strong><p>Consulta referencias vinculadas a cada perfil</p></div></article>
    </section>
    <label className="search-field source-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar fuente u organización..." aria-label="Buscar fuentes" /></label>
    {error && <Notice tone="error">{error}</Notice>}
    {loading && <p className="loading">Cargando las fuentes del catálogo…</p>}
    {!loading && !error && filteredSources.length === 0 && <section className="empty-state"><span className="empty-icon">▤</span><h2>{search ? 'No encontramos fuentes' : 'Aún no hay fuentes publicadas'}</h2><p>{search ? 'Prueba con otro término.' : 'Las referencias aparecerán cuando se incorpore información verificada al catálogo.'}</p>{!search && <Link className="text-link" to="/candidatos">Consultar catálogo →</Link>}</section>}
    {filteredSources.length > 0 && <section className="source-grid" aria-label="Fuentes consultables">{filteredSources.map((source) => <article className="source-card" key={source.id}><span className="feature-icon">▤</span><div><h2>{source.issuingOrganization ?? source.title}</h2><p>{source.title}</p><small>{source.sourceType}{source.publishedAt ? ` · ${source.publishedAt}` : ''}</small>{source.url && <a className="text-link" href={source.url} target="_blank" rel="noreferrer">Ver fuente ↗</a>}</div></article>)}</section>}
    <section className="trust-panel"><span className="feature-icon">✓</span><div><h2>Transparencia y verificación</h2><p>La información ausente en el catálogo no significa que la propuesta o el documento no existan.</p></div></section>
  </main>
}
