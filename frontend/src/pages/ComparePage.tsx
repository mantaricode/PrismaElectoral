import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/atoms/Button'
import { Notice } from '../components/atoms/Notice'
import { SourceList } from '../components/molecules/SourceList'
import { FormattedAnswer } from '../components/molecules/FormattedAnswer'
import { api } from '../services/api'
import type { AIAnswer, Candidacy, ProposalEvidence, Topic } from '../types'

function pageRange(start: number | string | null | undefined, end: number | string | null | undefined) {
  if (start === null || start === undefined || start === '') return null
  return end !== null && end !== undefined && end !== '' && end !== start
    ? `${start}-${end}`
    : String(start)
}

function evidencePageLabel(evidence: ProposalEvidence) {
  const printedPages = pageRange(evidence.printedStartPage, evidence.printedEndPage)
  const pdfPages = pageRange(evidence.pdfStartPage, evidence.pdfEndPage)
  if (printedPages) return `Pág. impresa ${printedPages}${pdfPages ? ` · PDF ${pdfPages}` : ''}`
  if (pdfPages) return `Pág. PDF ${pdfPages}`
  return 'Página no registrada'
}

export function ComparePage() {
  const [candidates, setCandidates] = useState<Candidacy[]>([])
  const [topics, setTopics] = useState<Topic[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [selectedTopics, setSelectedTopics] = useState<number[]>([])
  const [result, setResult] = useState<AIAnswer | null>(null)
  const [question, setQuestion] = useState('')
  const [followup, setFollowup] = useState<AIAnswer | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')
  const activeRequest = useRef(0)
  const activeController = useRef<AbortController | null>(null)
  const selectedCandidates = useMemo(() => selected.map((id) => candidates.find((candidate) => candidate.id === id)).filter((candidate): candidate is Candidacy => Boolean(candidate)), [selected, candidates])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api.presidentialCandidates({ signal: controller.signal }),
      api.topics({ signal: controller.signal }),
    ])
      .then(([candidateData, topicData]) => {
        setCandidates(candidateData)
        setTopics(topicData)
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setCatalogError(cause instanceof Error ? cause.message : 'No fue posible cargar candidaturas y temas.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false)
      })
    return () => {
      controller.abort()
      activeController.current?.abort()
    }
  }, [])

  function cancelActiveRequest() {
    activeRequest.current += 1
    activeController.current?.abort()
    activeController.current = null
    setLoading(false)
  }

  function toggleCandidate(id: number) {
    cancelActiveRequest()
    setResult(null); setFollowup(null); setError('')
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length < 2 ? [...current, id] : [current[1], id])
  }
  function toggleTopic(id: number) {
    cancelActiveRequest()
    setResult(null); setFollowup(null)
    setSelectedTopics((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])
  }
  async function compare() {
    setError(''); setResult(null); setFollowup(null)
    if (selected.length !== 2 || selected[0] === selected[1]) { setError('Selecciona exactamente dos candidaturas diferentes.'); return }
    if (!selectedTopics.length) { setError('Selecciona al menos un tema para continuar.'); return }
    const requestId = ++activeRequest.current
    const controller = new AbortController()
    activeController.current = controller
    setLoading(true)
    try {
      const response = await api.compare(selected, selectedTopics, { signal: controller.signal })
      if (requestId === activeRequest.current) setResult(response)
    } catch (cause) {
      if (requestId === activeRequest.current && !controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'No fue posible generar la comparación.')
      }
    } finally {
      if (requestId === activeRequest.current) setLoading(false)
    }
  }
  async function askFollowup() {
    setError('')
    if (!question.trim()) return
    const requestId = ++activeRequest.current
    const controller = new AbortController()
    activeController.current = controller
    setLoading(true)
    try {
      const response = await api.askComparison(selected, selectedTopics, question.trim(), { signal: controller.signal })
      if (requestId === activeRequest.current) { setFollowup(response); setQuestion('') }
    } catch (cause) {
      if (requestId === activeRequest.current && !controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'No fue posible responder la pregunta.')
      }
    } finally {
      if (requestId === activeRequest.current) setLoading(false)
    }
  }
  function reset() {
    cancelActiveRequest()
    setSelected([]); setSelectedTopics([]); setResult(null); setFollowup(null); setQuestion(''); setError('')
  }

  return <main className="page-shell compare-page">
    <div className="page-heading"><p className="eyebrow">COMPARADOR DOCUMENTAL</p><h1>Dos perspectivas.<br /><em>Una valoración comparativa.</em></h1><p>Selecciona dos candidaturas presidenciales y los temas que quieras comparar. La IA explica sus diferencias y valora cuál propuesta es más sólida según sus objetivos, acciones, indicadores y población destinataria, no por la cantidad de documentos.</p></div>
    {catalogError && <Notice tone="error">{catalogError}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <section className="compare-section"><div className="section-title"><span>01</span><div><h2>Selecciona dos candidaturas</h2><p>Elige dos perfiles distintos incorporados al catálogo.</p></div></div>
      {catalogLoading ? <p className="loading">Cargando candidaturas…</p> : candidates.length === 0 ? <div className="empty-inline"><p>El catálogo validado todavía no contiene candidaturas disponibles para comparar.</p><Link className="text-link" to="/candidatos">Consultar catálogo →</Link></div> : <div className="selector-grid">{candidates.map((candidate) => {
        const checked = selected.includes(candidate.id)
        const disabled = !checked && selected.length === 2
        return <button type="button" className={`selector-card ${checked ? 'is-selected' : ''}`} key={candidate.id} onClick={() => toggleCandidate(candidate.id)} disabled={disabled} aria-pressed={checked}>
          <span className="selector-avatar">{candidate.photoUrl ? <img src={candidate.photoUrl} alt="" /> : <span aria-hidden="true">◉</span>}</span>
          <span className="selector-check">{checked ? '✓' : '+'}</span>
          <span><strong>{candidate.fullName}</strong><small>{candidate.party.name}</small><small>Candidato a la Presidencia · {candidate.election.name}</small></span>
        </button>
      })}</div>}
      <div className="selected-summary">{selectedCandidates.map((candidate, index) => <span key={candidate.id}><small>PERFIL {index + 1}</small>{candidate.fullName}</span>)}</div>
    </section>
    <section className="compare-section"><div className="section-title"><span>02</span><div><h2>Elige temas de interés</h2><p>Selecciona al menos uno para orientar la consulta.</p></div></div>
      {catalogLoading ? <p className="loading">Cargando temas…</p> : !topics.length ? <p className="muted">No hay temas activos disponibles en la API.</p> : <div className="topic-chips">{topics.map((topic) => <button key={topic.id} className={`topic-chip ${selectedTopics.includes(topic.id) ? 'is-selected' : ''}`} aria-pressed={selectedTopics.includes(topic.id)} onClick={() => toggleTopic(topic.id)}>{topic.name}</button>)}</div>}
    </section>
    <div className="compare-actions"><Button onClick={compare} disabled={loading || catalogLoading || Boolean(catalogError) || !candidates.length || !topics.length}>{loading ? 'Preparando análisis…' : 'Generar comparación →'}</Button><Button variant="secondary" onClick={reset}>Empezar de nuevo</Button></div>
    {result && <section className="result-card"><div className="result-label"><span>COMPARACIÓN DOCUMENTAL</span><span>{result.mode === 'ai' ? 'Valoración IA · propuesta más sólida por tema' : result.mode === 'documentary' ? 'Comparación por tema · sin valoración IA' : 'Evidencia insuficiente'}</span></div><h2>Comparación de propuestas</h2>
      {result.comparison && (() => {
        return <section className="comparison-verdict-panel" aria-label="Conclusión de la comparación">
          <p className="eyebrow">CONCLUSIÓN COMPARATIVA</p>
          <h3>Diferencias y evaluación de las propuestas</h3>
          <p className="comparison-verdict-intro">La evaluación no premia tener más propuestas o documentos. Compara el contenido, la coherencia y el nivel de desarrollo de cada planteamiento; no es una recomendación electoral.</p>
          {result.mode === 'ai' && result.comparison.analysis
            ? <FormattedAnswer text={result.comparison.analysis} citationPrefix="comparison" comparison />
            : <p className="comparison-analysis-unavailable">{result.comparison.analysisError ?? 'No se pudo generar una evaluación cualitativa con IA.'} Revisa las diferencias y propuestas documentadas abajo; no se asigna una propuesta superior automáticamente.</p>}
          <div className="comparison-criteria"><strong>Criterios de análisis</strong><span>Claridad del objetivo</span><span>Coherencia entre objetivo y acciones</span><span>Especificidad</span><span>Metas medibles</span><span>Correspondencia con la población</span></div>
        </section>
      })()}
      {result.comparison ? <div className="comparison-results">{result.comparison.topics.map((topic) => {
        const withProposals = topic.candidates.filter((candidate) => candidate.proposals.length > 0)
        const comparisonLabel = withProposals.length === topic.candidates.length
          ? 'Ambos candidatos registran propuestas en este tema'
          : withProposals.length === 1
            ? `Solo ${withProposals[0]?.name} registra propuestas en este tema`
            : 'Ningún candidato registra propuestas en este tema'
        return <section className="comparison-topic" key={topic.id}>
          <div className="comparison-topic-header"><h3>{topic.name}</h3><div className="comparison-topic-verdict">
            <span>{comparisonLabel}</span>
          </div></div>
          <div className="comparison-candidates">{topic.candidates.map((candidate) => <article className="comparison-candidate" key={candidate.candidacyId}>
            <header><div><strong>{candidate.name}</strong><small>{candidate.partyName || 'Organización no disponible'}</small></div><span>{candidate.proposals.length} {candidate.proposals.length === 1 ? 'propuesta' : 'propuestas'}</span></header>
            {candidate.proposals.length === 0 ? <p className="comparison-empty">No se encontraron propuestas registradas para este tema.</p> : candidate.proposals.map((proposal, index) => {
              const evidenceSourceIds = new Set(proposal.evidence.map((evidence) => evidence.source.id))
              const sourcesWithoutEvidence = proposal.sourceIds.filter((id) => !evidenceSourceIds.has(id))
              return <div className="comparison-proposal" key={`${proposal.title}-${index}`}>
                <h4>{proposal.title}</h4>
                <p>{proposal.summary.length > 220 ? `${proposal.summary.slice(0, 220).trim()}…` : proposal.summary}</p>
                {proposal.objective && <p className="comparison-detail"><strong>Objetivo:</strong> {proposal.objective.length > 180 ? `${proposal.objective.slice(0, 180).trim()}…` : proposal.objective}</p>}
                {(proposal.targetPopulation || proposal.territorialScope || proposal.generalTimeline) && <p className="comparison-meta">{[
                  proposal.targetPopulation && `Población: ${proposal.targetPopulation}`,
                  proposal.territorialScope && `Alcance: ${proposal.territorialScope}`,
                  proposal.generalTimeline && `Plazo: ${proposal.generalTimeline}`,
                ].filter(Boolean).join(' · ')}</p>}
                {proposal.actions.length > 0 && <p className="comparison-detail"><strong>Acciones:</strong> {proposal.actions.join(' · ')}</p>}
                {proposal.indicators.length > 0 && <p className="comparison-detail"><strong>Indicadores:</strong> {proposal.indicators.join(' · ')}</p>}
                <div className="proposal-evidence">
                  <strong>Fuentes y páginas</strong>
                  {proposal.evidence.length > 0 || sourcesWithoutEvidence.length > 0
                    ? <ul>
                      {proposal.evidence.map((evidence) => <li key={evidence.id}>
                        <div className="proposal-evidence-reference">
                          <a href={`#comparison-source-${evidence.source.id}`}>[F{evidence.source.id}] {evidence.source.title}</a>
                          <span>{evidencePageLabel(evidence)}</span>
                        </div>
                        {evidence.excerpt && <details><summary>Ver extracto</summary><p>{evidence.excerpt}</p></details>}
                      </li>)}
                      {sourcesWithoutEvidence.map((id) => {
                        const source = result.sources.find((item) => item.id === id)
                        return <li key={id}>
                          <div className="proposal-evidence-reference">
                            <a href={`#comparison-source-${id}`}>[F{id}] {source?.title ?? 'Fuente registrada'}</a>
                            <span>Página no asociada a un extracto</span>
                          </div>
                        </li>
                      })}
                    </ul>
                    : <p>No hay fuente ni página vinculada a esta propuesta en la base de datos.</p>}
                </div>
              </div>
            })}
          </article>)}</div>
        </section>
      })}</div> : <FormattedAnswer text={result.answer} citationPrefix="comparison" comparison />}
      <div className="source-heading"><h3>Fuentes consultadas</h3><p>Las referencias [F] identifican el documento asociado a cada propuesta.</p></div><SourceList sources={result.sources} citationPrefix="comparison" />{result.evidenceAvailable && <div className="followup"><h3>¿Tienes otra pregunta sobre esta comparación?</h3><textarea value={question} maxLength={1000} onChange={(event) => setQuestion(event.target.value)} placeholder="Pregunta sobre los temas y las fuentes de este análisis…" /><Button onClick={askFollowup} disabled={loading || !question.trim()}>{loading ? 'Consultando…' : 'Hacer pregunta'}</Button>{followup && <div className="answer"><FormattedAnswer text={followup.answer} citationPrefix="comparison-followup" comparison /><SourceList sources={followup.sources} citationPrefix="comparison-followup" /></div>}</div>}</section>}
    <p className="privacy-note">La consulta es anónima. No se guarda un historial personal de preguntas.</p>
  </main>
}
