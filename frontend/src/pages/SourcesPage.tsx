import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../components/atoms/Notice'
import { api } from '../services/api'
import {
  sourceDocumentTypes,
  sourceNatures,
  sourceVerificationStatuses,
  type PaginatedResponse,
  type SourceCatalogFilters,
  type SourceCatalogItem,
  type SourceDetail,
  type SourceDocumentType,
  type SourceNature,
  type SourceVerificationStatus,
} from '../types'

const pageSize = 20
type FilterState = {
  search: string
  naturaleza: SourceNature | ''
  tipo_documento: SourceDocumentType | ''
  entidad_emisora: string
  estado_verificacion: SourceVerificationStatus | ''
  page: number
}

const emptyCatalog: PaginatedResponse<SourceCatalogItem> = {
  data: [],
  pagination: { page: 1, limit: pageSize, total: 0, totalPages: 0 },
}

function sourceNatureFromInput(value: string): SourceNature | '' {
  return sourceNatures.find((nature) => nature === value) ?? ''
}

function documentTypeFromInput(value: string): SourceDocumentType | '' {
  return sourceDocumentTypes.find((type) => type === value) ?? ''
}

function verificationStatusFromInput(value: string): SourceVerificationStatus | '' {
  return sourceVerificationStatuses.find((status) => status === value) ?? ''
}

export function SourcesPage() {
  const [catalog, setCatalog] = useState(emptyCatalog)
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    naturaleza: '',
    tipo_documento: '',
    entidad_emisora: '',
    estado_verificacion: '',
    page: 1,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedSource, setSelectedSource] = useState<SourceDetail | null>(null)
  const [sourceLoading, setSourceLoading] = useState(false)
  const [sourceError, setSourceError] = useState('')
  const sourceController = useRef<AbortController | null>(null)

  const query = useMemo<SourceCatalogFilters>(() => ({
    page: filters.page,
    limit: pageSize,
    search: filters.search.trim() || undefined,
    naturaleza: filters.naturaleza || undefined,
    tipo_documento: filters.tipo_documento || undefined,
    entidad_emisora: filters.entidad_emisora.trim() || undefined,
    estado_verificacion: filters.estado_verificacion || undefined,
  }), [filters])

  useEffect(() => {
    const controller = new AbortController()
    api.sources(query, { signal: controller.signal })
      .then(setCatalog)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'No fue posible cargar el catálogo de fuentes.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [query])

  useEffect(() => () => sourceController.current?.abort(), [])

  function updateFilters(update: Partial<FilterState>) {
    setLoading(true)
    setError('')
    setFilters((current) => ({ ...current, ...update, page: 1 }))
  }

  function changePage(page: number) {
    setLoading(true)
    setError('')
    setFilters((current) => ({ ...current, page }))
  }

  async function loadSource(sourceId: number) {
    sourceController.current?.abort()
    const controller = new AbortController()
    sourceController.current = controller
    setSelectedSource(null)
    setSourceError('')
    setSourceLoading(true)
    try {
      setSelectedSource(await api.source(sourceId, { signal: controller.signal }))
    } catch (cause) {
      if (!controller.signal.aborted) {
        setSourceError(cause instanceof Error ? cause.message : 'No fue posible cargar la ficha de la fuente.')
      }
    } finally {
      if (!controller.signal.aborted) setSourceLoading(false)
    }
  }

  return <main className="page-shell info-page">
    <section className="page-banner">
      <p className="eyebrow">FUENTES DOCUMENTALES</p>
      <h1>Catálogo de <em>fuentes</em></h1>
      <p>Consulta los documentos incorporados y sus datos de procedencia. Las fuentes vinculadas a candidaturas también aparecen en sus perfiles.</p>
    </section>
    <p className="catalog-count">{loading ? 'Cargando catálogo…' : `${catalog.pagination.total} fuentes encontradas`}</p>
    <div className="catalog-filters source-filters">
      <label className="catalog-filter"><span>Buscar por título o entidad emisora</span>
        <input value={filters.search} maxLength={500} onChange={(event) => updateFilters({ search: event.target.value })} placeholder="Título o entidad emisora" />
      </label>
      <label className="catalog-filter"><span>Naturaleza</span>
        <select value={filters.naturaleza} onChange={(event) => updateFilters({ naturaleza: sourceNatureFromInput(event.target.value) })}>
          <option value="">Todas</option>
          {sourceNatures.map((nature) => <option key={nature} value={nature}>{nature === 'OFICIAL' ? 'Oficial' : 'Tercero'}</option>)}
        </select>
      </label>
      <label className="catalog-filter"><span>Tipo de documento</span>
        <select value={filters.tipo_documento} onChange={(event) => updateFilters({ tipo_documento: documentTypeFromInput(event.target.value) })}>
          <option value="">Todos</option>
          {sourceDocumentTypes.map((type) => <option key={type} value={type}>{type.replaceAll('_', ' ')}</option>)}
        </select>
      </label>
      <label className="catalog-filter"><span>Entidad emisora exacta</span>
        <input value={filters.entidad_emisora} maxLength={220} onChange={(event) => updateFilters({ entidad_emisora: event.target.value })} placeholder="Nombre de la entidad" />
      </label>
      <label className="catalog-filter"><span>Estado de verificación</span>
        <select value={filters.estado_verificacion} onChange={(event) => updateFilters({ estado_verificacion: verificationStatusFromInput(event.target.value) })}>
          <option value="">Todos</option>
          {sourceVerificationStatuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
        </select>
      </label>
    </div>
    {(filters.search || filters.naturaleza || filters.tipo_documento || filters.entidad_emisora || filters.estado_verificacion) && <button className="text-link filter-reset" type="button" onClick={() => updateFilters({ search: '', naturaleza: '', tipo_documento: '', entidad_emisora: '', estado_verificacion: '' })}>Restablecer filtros</button>}
    {error && <Notice tone="error">{error}</Notice>}
    {loading && <p className="loading">Cargando fuentes documentales…</p>}
    {!loading && !error && catalog.data.length === 0 && <section className="empty-state">
      <span className="empty-icon">▤</span>
      <h2>{filters.search || filters.naturaleza || filters.tipo_documento || filters.entidad_emisora || filters.estado_verificacion ? 'No hay resultados para estos filtros' : 'Aún no hay fuentes registradas'}</h2>
      <p>{filters.search || filters.naturaleza || filters.tipo_documento || filters.entidad_emisora || filters.estado_verificacion ? 'Prueba otros términos o restablece los filtros.' : 'Las fuentes aparecerán aquí cuando se incorpore documentación verificada. Las referencias relacionadas se muestran también en los perfiles correspondientes.'}</p>
      {!filters.search && !filters.naturaleza && !filters.tipo_documento && !filters.entidad_emisora && !filters.estado_verificacion && <Link className="text-link" to="/candidatos">Consultar candidaturas →</Link>}
    </section>}
    {!loading && !error && catalog.data.length > 0 && <section className="source-grid" aria-label="Catálogo general de fuentes">
      {catalog.data.map((source) => <article className="source-card" key={source.id}>
        <span className="feature-icon">▤</span>
        <div>
          <h2>{source.issuingOrganization ?? source.title}</h2>
          <p>{source.title}</p>
          <small>{source.sourceType.replaceAll('_', ' ')} · {source.nature === 'OFICIAL' ? 'Oficial' : 'Tercero'} · {source.verificationStatus.replaceAll('_', ' ')}{source.publishedAt ? ` · ${source.publishedAt}` : ''}</small>
          <button className="text-link" type="button" onClick={() => void loadSource(source.id)}>Ver ficha documental</button>
          {source.url && <a className="text-link" href={source.url} target="_blank" rel="noreferrer">Ver documento original ↗</a>}
        </div>
      </article>)}
    </section>}
    {!loading && !error && catalog.pagination.totalPages > 1 && <nav className="catalog-pagination" aria-label="Paginación del catálogo de fuentes">
      <button className="button button--secondary" type="button" disabled={filters.page <= 1} onClick={() => changePage(filters.page - 1)}>Anterior</button>
      <span>Página {catalog.pagination.page} de {catalog.pagination.totalPages}</span>
      <button className="button button--secondary" type="button" disabled={filters.page >= catalog.pagination.totalPages} onClick={() => changePage(filters.page + 1)}>Siguiente</button>
    </nav>}
    {(sourceLoading || sourceError || selectedSource) && <section className="content-card" aria-live="polite">
      {sourceLoading && <p className="loading">Cargando ficha documental…</p>}
      {sourceError && <Notice tone="error">{sourceError}</Notice>}
      {selectedSource && <>
        <h2>{selectedSource.title}</h2>
        <p><strong>Entidad emisora:</strong> {selectedSource.issuingOrganization ?? 'No especificada'}</p>
        <p><strong>Tipo:</strong> {selectedSource.sourceType.replaceAll('_', ' ')} · <strong>Procedencia:</strong> {selectedSource.nature === 'OFICIAL' ? 'Oficial' : 'Tercero'}</p>
        <p><strong>Verificación:</strong> {selectedSource.verificationStatus.replaceAll('_', ' ')}</p>
        {selectedSource.pageCount !== null && <p><strong>Páginas:</strong> {selectedSource.pageCount}</p>}
        {selectedSource.observations && <p>{selectedSource.observations}</p>}
      </>}
    </section>}
  </main>
}
