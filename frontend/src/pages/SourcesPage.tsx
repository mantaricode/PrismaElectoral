import { useEffect, useState } from 'react'
import { EmptyState } from '../components/atoms/EmptyState'
import { Notice } from '../components/atoms/Notice'
import { api } from '../services/api'
import type {
  PaginatedResponse,
  SourceCatalogItem,
  SourceDetail,
} from '../types'

type SourceTab = 'all' | 'OFICIAL' | 'TERCIARIA'
const pageSize = 100

const emptyCatalog: PaginatedResponse<SourceCatalogItem> = {
  data: [],
  pagination: { page: 1, limit: pageSize, total: 0, totalPages: 0 },
}

export function SourcesPage() {
  const [activeTab, setActiveTab] = useState<SourceTab>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [catalog, setCatalog] = useState(emptyCatalog)
  const [selectedSource, setSelectedSource] = useState<SourceDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [sourceLoading, setSourceLoading] = useState(false)
  const [error, setError] = useState('')
  const [sourceError, setSourceError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.sources({
      page,
      limit: pageSize,
      search: search.trim() || undefined,
      category: activeTab === 'all' ? undefined : activeTab,
    }, { signal: controller.signal })
      .then(setCatalog)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'No fue posible cargar el directorio de fuentes.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [activeTab, page, search])

  async function showSource(sourceId: number) {
    setSelectedSource(null)
    setSourceError('')
    setSourceLoading(true)
    try {
      setSelectedSource(await api.source(sourceId))
    } catch (cause) {
      setSourceError(cause instanceof Error ? cause.message : 'No fue posible cargar la ficha de la fuente.')
    } finally {
      setSourceLoading(false)
    }
  }

  const tabs: Array<{ value: SourceTab; label: string }> = [
    { value: 'all', label: 'Todas' },
    { value: 'OFICIAL', label: 'Oficiales' },
    { value: 'TERCIARIA', label: 'Terciarias' },
  ]

  return <main className="page-shell phase-page">
    <header className="page-heading">
      <p className="eyebrow">DIRECTORIO DOCUMENTAL</p>
      <h1>Fuentes</h1>
      <p>Busca fuentes incorporadas al catálogo y consulta sus datos de procedencia.</p>
    </header>
    <div className="phase-tabs" role="tablist" aria-label="Tipo de fuente">
      {tabs.map((tab) => <button
        key={tab.value}
        id={`source-tab-${tab.value}`}
        type="button"
        role="tab"
        aria-selected={activeTab === tab.value}
        aria-controls="source-directory-panel"
        className={activeTab === tab.value ? 'is-active' : ''}
        onClick={() => {
          setLoading(true)
          setError('')
          setPage(1)
          setActiveTab(tab.value)
        }}
      >{tab.label}</button>)}
    </div>
    <label className="phase-search">
      <span>Buscar por nombre, tipo o descripción</span>
      <input
        value={search}
        onChange={(event) => {
          setLoading(true)
          setError('')
          setPage(1)
          setSearch(event.target.value)
        }}
        placeholder="Buscar fuentes"
        maxLength={100}
      />
    </label>
    <p className="phase-count" aria-live="polite">{loading ? 'Cargando directorio…' : `${catalog.pagination.total} fuentes`}</p>
    {error && <Notice tone="error">{error}</Notice>}
    <section id="source-directory-panel" className="phase-source-directory" role="tabpanel" aria-labelledby={`source-tab-${activeTab}`}>
      {loading && <p className="loading" role="status">Cargando fuentes…</p>}
      {!loading && !error && catalog.data.length === 0 && <EmptyState
        title={search ? 'No hay resultados para la búsqueda' : 'Aún no hay fuentes cargadas'}
        description={search ? 'Prueba con otros términos.' : 'Las fuentes aparecerán aquí cuando se incorporen al directorio.'}
      />}
      {!loading && !error && catalog.data.length > 0 && <div className="phase-card-grid" aria-label="Directorio de fuentes">
        {catalog.data.map((source) => <article className="phase-card phase-source-card" key={source.id}>
          {source.iconUrl && <img className="phase-source-icon" src={source.iconUrl} alt="" />}
          <p className="eyebrow">{source.category === 'OFICIAL' ? 'OFICIAL' : 'TERCIARIA'}</p>
          <h2>{source.name}</h2>
          <p>{source.subtype}</p>
          <p>{source.description ?? 'Sin información registrada'}</p>
          <div className="phase-source-actions">
            <button type="button" className="phase-text-link" onClick={() => void showSource(source.id)}>Ver ficha</button>
            <a href={source.url} target="_blank" rel="noopener noreferrer">Abrir fuente ↗</a>
          </div>
        </article>)}
      </div>}
    </section>
    {!loading && !error && catalog.pagination.totalPages > 1 && <nav className="phase-pagination" aria-label="Paginación del directorio de fuentes">
      <button className="phase-button phase-button--outline" type="button" disabled={page <= 1} onClick={() => {
        setLoading(true); setError(''); setPage((current) => current - 1)
      }}>Anterior</button>
      <span>Página {page} de {catalog.pagination.totalPages}</span>
      <button className="phase-button phase-button--outline" type="button" disabled={page >= catalog.pagination.totalPages} onClick={() => {
        setLoading(true); setError(''); setPage((current) => current + 1)
      }}>Siguiente</button>
    </nav>}
    {(sourceLoading || sourceError || selectedSource) && <section className="phase-panel phase-source-detail" aria-live="polite">
      {sourceLoading && <p className="loading" role="status">Cargando ficha de fuente…</p>}
      {sourceError && <Notice tone="error">{sourceError}</Notice>}
      {selectedSource && <>
        <h2>{selectedSource.name}</h2>
        <dl className="party-fields">
          <div className="party-field"><dt>Procedencia</dt><dd>{selectedSource.category === 'OFICIAL' ? 'Oficial' : 'Terciaria'}</dd></div>
          <div className="party-field"><dt>Tipo</dt><dd>{selectedSource.subtype}</dd></div>
          <div className="party-field"><dt>Descripción</dt><dd>{selectedSource.description ?? 'Sin información registrada'}</dd></div>
        </dl>
        <a href={selectedSource.url} target="_blank" rel="noopener noreferrer">Abrir fuente original ↗</a>
      </>}
    </section>}
  </main>
}
