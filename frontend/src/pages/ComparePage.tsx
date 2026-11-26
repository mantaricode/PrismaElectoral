import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/atoms/Button'
import { Notice } from '../components/atoms/Notice'
import { SourceList } from '../components/molecules/SourceList'
import { FormattedAnswer } from '../components/molecules/FormattedAnswer'
import { api } from '../services/api'
import type { AIAnswer, Candidate, Topic } from '../types'

export function ComparePage() {
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [topics, setTopics] = useState<Topic[]>([])
  const [selected, setSelected] = useState<number[]>([])
  const [selectedTopics, setSelectedTopics] = useState<number[]>([])
  const [result, setResult] = useState<AIAnswer | null>(null)
  const [question, setQuestion] = useState('')
  const [followup, setFollowup] = useState<AIAnswer | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [catalogReady, setCatalogReady] = useState(false)
  const activeRequest = useRef(0)
  const selectedCandidates = useMemo(() => selected.map((id) => candidates.find((candidate) => candidate.id === id)).filter((candidate): candidate is Candidate => Boolean(candidate)), [selected, candidates])

  useEffect(() => {
    Promise.all([api.candidates(), api.topics()])
      .then(([candidateData, topicData]) => { setCandidates(candidateData); setTopics(topicData); setCatalogReady(true) })
      .catch((cause: Error) => { setError(cause.message); setCatalogReady(true) })
  }, [])

  function toggleCandidate(id: number) {
    activeRequest.current += 1
    setLoading(false)
    setResult(null); setFollowup(null); setError('')
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length < 2 ? [...current, id] : [current[1], id])
  }
  function toggleTopic(id: number) {
    activeRequest.current += 1
    setLoading(false)
    setResult(null); setFollowup(null)
    setSelectedTopics((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])
  }
  async function compare() {
    setError(''); setResult(null); setFollowup(null)
    if (selected.length !== 2 || selected[0] === selected[1]) { setError('Selecciona exactamente dos candidaturas diferentes.'); return }
    if (!selectedTopics.length) { setError('Selecciona al menos un tema para continuar.'); return }
    const requestId = ++activeRequest.current
    setLoading(true)
    try {
      const response = await api.compare(selected, selectedTopics)
      if (requestId === activeRequest.current) setResult(response)
    } catch (cause) {
      if (requestId === activeRequest.current) setError((cause as Error).message)
    } finally {
      if (requestId === activeRequest.current) setLoading(false)
    }
  }
  async function askFollowup() {
    setError('')
    if (!question.trim()) return
    const requestId = ++activeRequest.current
    setLoading(true)
    try {
      const response = await api.askComparison(selected, selectedTopics, question.trim())
      if (requestId === activeRequest.current) { setFollowup(response); setQuestion('') }
    } catch (cause) {
      if (requestId === activeRequest.current) setError((cause as Error).message)
    } finally {
      if (requestId === activeRequest.current) setLoading(false)
    }
  }
  function reset() {
    activeRequest.current += 1
    setLoading(false)
    setSelected([]); setSelectedTopics([]); setResult(null); setFollowup(null); setQuestion(''); setError('')
  }

  return <main className="page-shell compare-page">
    <div className="page-heading"><p className="eyebrow">COMPARADOR DESCRIPTIVO</p><h1>Dos perspectivas.<br /><em>Un análisis documentado.</em></h1><p>Selecciona dos candidaturas y uno o varios temas. La comparación describe la información disponible, sin recomendar ni puntuar.</p></div>
    {error && <Notice tone="error">{error}</Notice>}
    <section className="compare-section"><div className="section-title"><span>01</span><div><h2>Selecciona dos candidaturas</h2><p>Elige dos perfiles distintos incorporados al catálogo.</p></div></div>
      {!catalogReady ? <p className="loading">Cargando candidaturas…</p> : candidates.length === 0 ? <div className="empty-inline"><p>El catálogo validado todavía no contiene candidaturas.</p><Link className="text-link" to="/candidatos">Consultar catálogo →</Link></div> : <div className="selector-grid">{candidates.map((candidate) => {
        const checked = selected.includes(candidate.id)
        const disabled = !checked && selected.length === 2
        return <button type="button" className={`selector-card ${checked ? 'is-selected' : ''}`} key={candidate.id} onClick={() => toggleCandidate(candidate.id)} disabled={disabled} aria-pressed={checked}><span className="selector-check">{checked ? '✓' : '+'}</span><span><strong>{candidate.fullName}</strong><small>{candidate.party.name} · {candidate.cargoPostulado} · {candidate.election.name}</small></span></button>
      })}</div>}
      <div className="selected-summary">{selectedCandidates.map((candidate, index) => <span key={candidate.id}><small>PERFIL {index + 1}</small>{candidate.fullName}</span>)}</div>
    </section>
    <section className="compare-section"><div className="section-title"><span>02</span><div><h2>Elige temas de interés</h2><p>Selecciona al menos uno para orientar la consulta.</p></div></div>
      {!topics.length ? <p className="muted">No hay temas disponibles hasta que se cargue un corpus validado.</p> : <div className="topic-chips">{topics.map((topic) => <button key={topic.id} className={`topic-chip ${selectedTopics.includes(topic.id) ? 'is-selected' : ''}`} aria-pressed={selectedTopics.includes(topic.id)} onClick={() => toggleTopic(topic.id)}>{topic.name}</button>)}</div>}
    </section>
    <div className="compare-actions"><Button onClick={compare} disabled={loading || !catalogReady}>{loading ? 'Preparando análisis…' : 'Generar comparación →'}</Button><Button variant="secondary" onClick={reset}>Empezar de nuevo</Button></div>
    {result && <section className="result-card"><div className="result-label"><span>COMPARACIÓN DOCUMENTAL</span><span>{result.mode === 'ai' ? 'Asistencia IA · con fuentes' : result.mode === 'documentary' ? 'Temas seleccionados · propuestas registradas' : 'Evidencia insuficiente'}</span></div><h2>Comparación por temas seleccionados</h2><FormattedAnswer text={result.answer} citationPrefix="comparison" comparison /><div className="source-heading"><h3>Fuentes consultadas</h3><p>Las etiquetas F que aparecen en el análisis identifican aquí el documento que respalda cada afirmación.</p></div><SourceList sources={result.sources} citationPrefix="comparison" />{result.evidenceAvailable && <div className="followup"><h3>¿Tienes otra pregunta sobre esta comparación?</h3><textarea value={question} maxLength={1000} onChange={(event) => setQuestion(event.target.value)} placeholder="Pregunta sobre los temas y las fuentes de este análisis…" /><Button onClick={askFollowup} disabled={loading || !question.trim()}>{loading ? 'Consultando…' : 'Hacer pregunta'}</Button>{followup && <div className="answer"><FormattedAnswer text={followup.answer} citationPrefix="comparison-followup" comparison /><SourceList sources={followup.sources} citationPrefix="comparison-followup" /></div>}</div>}</section>}
    <p className="privacy-note">La consulta es anónima. No se guarda un historial personal de preguntas.</p>
  </main>
}
