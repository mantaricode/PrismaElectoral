import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Notice } from '../components/atoms/Notice'
import { SourceList } from '../components/molecules/SourceList'
import { FormattedAnswer } from '../components/molecules/FormattedAnswer'
import { api } from '../services/api'
import type { AIAnswer, CandidacyProfile } from '../types'

export function CandidateDetailPage() {
  const { id } = useParams()
  const [activeTab, setActiveTab] = useState<'resumen' | 'propuestas' | 'trayectoria' | 'declaraciones'>('resumen')
  const [profileResult, setProfileResult] = useState<{
    id: number
    candidate?: CandidacyProfile
    error?: string
  } | null>(null)
  const [questionError, setQuestionError] = useState('')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<AIAnswer | null>(null)
  const [asking, setAsking] = useState(false)
  const questionController = useRef<AbortController | null>(null)
  const candidateId = Number(id)
  const candidate = profileResult?.id === candidateId ? profileResult.candidate ?? null : null
  const profileError = profileResult?.id === candidateId ? profileResult.error : undefined

  useEffect(() => {
    const controller = new AbortController()
    if (!id || !/^\d+$/.test(id) || Number(id) < 1) return () => controller.abort()
    questionController.current?.abort()
    api.candidate(Number(id), { signal: controller.signal })
      .then((data) => setProfileResult({ id: Number(id), candidate: data }))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setProfileResult({
            id: Number(id),
            error: cause instanceof Error ? cause.message : 'No fue posible cargar el perfil.',
          })
        }
      })
    return () => {
      controller.abort()
      questionController.current?.abort()
    }
  }, [id])

  async function ask() {
    if (!id || !question.trim()) return
    const controller = new AbortController()
    questionController.current = controller
    setAsking(true); setQuestionError(''); setAnswer(null)
    try {
      setAnswer(await api.askCandidate(Number(id), question.trim(), { signal: controller.signal }))
      setQuestion('')
    } catch (cause) {
      if (!controller.signal.aborted) {
        setQuestionError(cause instanceof Error ? cause.message : 'No fue posible responder la consulta.')
      }
    } finally {
      if (!controller.signal.aborted) setAsking(false)
    }
  }

  if (!id || !/^\d+$/.test(id) || candidateId < 1) return <main className="page-shell"><Notice tone="error">El identificador de la candidatura no es válido.</Notice><Link className="text-link" to="/candidatos">Volver al catálogo</Link></main>
  if (profileError) return <main className="page-shell"><Notice tone="error">{profileError}</Notice><Link className="text-link" to="/candidatos">Volver al catálogo</Link></main>
  if (!candidate) return <main className="page-shell"><p className="loading">Cargando perfil…</p></main>

  return <main className="page-shell">
    <Link className="back-link" to="/candidatos">Inicio　›　Candidaturas　›　{candidate.fullName}</Link>
    <header className="profile-header"><p className="eyebrow">{candidate.party.name} · {candidate.cargoPostulado} · {candidate.election.name}</p><h1>{candidate.fullName}</h1><p>Información pública vinculada a fuentes documentales</p></header>
    <nav className="profile-tabs" aria-label="Secciones del perfil">
      {([
        ['resumen', 'Resumen'],
        ['propuestas', 'Propuestas'],
        ['trayectoria', 'Trayectoria'],
        ['declaraciones', 'Declaraciones'],
      ] as const).map(([tab, label]) => <button key={tab} type="button" className={activeTab === tab ? 'is-active' : ''} aria-current={activeTab === tab ? 'page' : undefined} onClick={() => setActiveTab(tab)}>{label}</button>)}
    </nav>
    {activeTab === 'resumen' && <div className="profile-layout">
      <div>
        <section className="content-card"><h2>Sobre el candidato</h2><p>{candidate.biography ?? 'Dato no disponible.'}</p></section>
        <section className="content-card"><h2>Principales propuestas</h2>
          {!candidate.proposals.length && <p className="muted">No hay propuestas registradas en el corpus. Esto no significa que no existan.</p>}
          <div className="profile-proposals">{candidate.proposals.slice(0, 3).map((proposal) => <article className="proposal" key={proposal.id}><h3>{proposal.title}</h3><p>{proposal.description}</p><p className="topic-list">{proposal.topics.map((topic) => topic.name).join(' · ')}</p><button className="profile-proposal-link" type="button" onClick={() => setActiveTab('propuestas')}>Ver propuesta →</button></article>)}</div>
        </section>
      </div>
      <aside>
        <section className="content-card"><h2>Información general</h2><p><strong>Partido político</strong><br />{candidate.party.name}</p>{candidate.party.description && <p>{candidate.party.description}</p>}<SourceList sources={candidate.party.sources ?? []} /></section>
        <section className="content-card"><h2>Documentos del candidato</h2>
          {!candidate.plans.length && <p className="muted">No hay documentos registrados en el corpus.</p>}
          {candidate.plans.map((plan) => <div className="plan-row" key={plan.id}><h3>{plan.title}</h3><SourceList sources={plan.sources} /></div>)}
          <SourceList sources={candidate.sources ?? []} />
        </section>
      </aside>
    </div>}
    {activeTab === 'propuestas' && <section className="content-card"><h2>Propuestas de gobierno</h2><p>Propuestas y planes vinculados a los temas disponibles en el catálogo.</p>
      {!candidate.plans.length && !candidate.proposals.length && <p className="muted">No hay planes o propuestas registradas en el corpus. Esto no significa que no existan.</p>}
      {candidate.plans.map((plan) => <div className="plan-row" key={plan.id}><h3>{plan.title}</h3><SourceList sources={plan.sources} /></div>)}
      {candidate.proposals.map((proposal) => <article className="proposal" key={proposal.id}><h3>{proposal.title}</h3><p>{proposal.description}</p><p className="topic-list">{proposal.topics.map((topic) => topic.name).join(' · ')}</p><SourceList sources={proposal.sources} /></article>)}
    </section>}
    {activeTab === 'trayectoria' && <section className="content-card"><h2>Trayectoria documentada</h2><p>Antecedentes y registros disponibles en las fuentes incorporadas.</p>
      {!candidate.antecedents.length && <p className="muted">No hay registros de trayectoria disponibles en el corpus.</p>}
      {candidate.antecedents.map((entry) => <article className="proposal" key={entry.id}><p className="eyebrow">{entry.recordType} · {entry.eventDate ?? 'Fecha no disponible'}</p><p>{entry.description}</p>{entry.legalStatus && <p><strong>Estado documentado:</strong> {entry.legalStatus}</p>}<SourceList sources={entry.sources} /></article>)}
      <div className="plan-row"><h2>Conflictos documentales</h2>
        {!candidate.conflicts.length && <p className="muted">No hay conflictos documentales registrados para esta candidatura y sus entidades relacionadas.</p>}
        {candidate.conflicts.map((conflict) => <article className="proposal" key={conflict.id}>
          <p className="eyebrow">{conflict.type} · {conflict.state}</p>
          <p>{conflict.description}</p>
          {conflict.resolutionCriteria && <p><strong>Criterio de resolución:</strong> {conflict.resolutionCriteria}</p>}
          <SourceList sources={conflict.sources.map(({ source }) => source)} />
        </article>)}
      </div>
    </section>}
    {activeTab === 'declaraciones' && <section className="content-card"><h2>Declaraciones y antecedentes</h2><p>Registros de declaraciones disponibles en el corpus documental.</p>
      {candidate.antecedents.filter((entry) => entry.recordType.toLocaleLowerCase().includes('declar')).length === 0 && <p className="muted">No hay declaraciones registradas en el corpus. La ausencia de registros no implica que no existan.</p>}
      {candidate.antecedents.filter((entry) => entry.recordType.toLocaleLowerCase().includes('declar')).map((entry) => <article className="proposal" key={entry.id}><p className="eyebrow">{entry.recordType} · {entry.eventDate ?? 'Fecha no disponible'}</p><p>{entry.description}</p>{entry.legalStatus && <p><strong>Estado documentado:</strong> {entry.legalStatus}</p>}<SourceList sources={entry.sources} /></article>)}
    </section>}
    {activeTab === 'resumen' && <section className="content-card question-card"><p className="eyebrow">CONSULTA DOCUMENTAL</p><h2>¿Qué quieres conocer?</h2><p>Las respuestas se limitan a la información recuperada del corpus y muestran sus fuentes.</p>
      <label className="question-input"><span className="sr-only">Escribe una pregunta sobre la candidatura</span><textarea value={question} maxLength={1000} onChange={(event) => setQuestion(event.target.value)} placeholder="Escribe una pregunta sobre la información documentada…" /></label>
      <button className="button button--primary" disabled={asking || !question.trim()} onClick={ask}>{asking ? 'Consultando…' : 'Consultar información'}</button>
      {questionError && <Notice tone="error">{questionError}</Notice>}
      {answer && <div className="answer"><h3>Respuesta basada en fuentes</h3><FormattedAnswer text={answer.answer} citationPrefix="profile" /><div className="source-heading"><h3>Fuentes consultadas</h3><p>Las etiquetas F del texto identifican el documento que respalda cada afirmación.</p></div><SourceList sources={answer.sources} citationPrefix="profile" /></div>}
    </section>}
  </main>
}
