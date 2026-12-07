import type { SourceReference } from '../../types'

export function SourceList({ sources, citationPrefix }: { sources: SourceReference[]; citationPrefix?: string }) {
  if (!sources.length) return <p className="muted">No hay fuentes registradas para esta información.</p>
  return <ul className="source-list">
    {sources.map((source) => <li key={source.id}>
      {citationPrefix && <span className="source-reference" id={`${citationPrefix}-source-${source.id}`}>F{source.id}</span>}
      <span>{source.title ?? source.name ?? 'Fuente'}</span>
      {(source.issuingOrganization ?? source.category) && <span className="muted"> · {source.issuingOrganization ?? source.category}</span>}
      {source.publishedAt && <span className="muted"> · {source.publishedAt}</span>}
      {source.url && <a href={source.url} target="_blank" rel="noreferrer">Consultar fuente ↗</a>}
    </li>)}
  </ul>
}
