import { useEffect, useRef, useState } from 'react'
import { Notice } from '../components/atoms/Notice'
import { FormattedAnswer } from '../components/molecules/FormattedAnswer'
import { SourceList } from '../components/molecules/SourceList'
import { api } from '../services/api'
import type { AIAnswer } from '../types'

export function ChatPage() {
  const [question, setQuestion] = useState('')
  const [submittedQuestion, setSubmittedQuestion] = useState('')
  const [answer, setAnswer] = useState<AIAnswer | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const activeController = useRef<AbortController | null>(null)

  useEffect(() => () => activeController.current?.abort(), [])

  async function ask() {
    if (!question.trim()) return
    const sentQuestion = question.trim()
    const controller = new AbortController()
    activeController.current = controller
    setLoading(true)
    setError('')
    setAnswer(null)
    try {
      const response = await api.askQuestion(sentQuestion, { signal: controller.signal })
      setSubmittedQuestion(sentQuestion)
      setAnswer(response)
      setQuestion('')
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'No fue posible responder la consulta.')
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  function reset() {
    activeController.current?.abort()
    activeController.current = null
    setLoading(false)
    setQuestion('')
    setSubmittedQuestion('')
    setAnswer(null)
    setError('')
  }

  return <main className="chat-page">
    <section className="chat-banner">
      <div className="chat-banner-art" aria-hidden="true"><span className="chat-flag"><i /><b>✺</b><i /></span><div className="chat-landmark">PALACIO<br />DE GOBIERNO</div></div>
      <div className="chat-banner-copy"><h1>Chat de <em>consultas</em></h1><p>Resuelve tus dudas sobre los candidatos, sus propuestas<br className="desktop-break" /> y temas electorales con el apoyo de inteligencia artificial.</p></div>
    </section>
    <section className="chat-panel">
      <header className="chat-header"><span className="feature-icon chat-bot-icon">♧</span><div><h2>Asistente electoral <span className="ai-badge">IA</span></h2><p>Te ayuda a resolver tus dudas con información confiable y documentada.</p></div><button className="button button--secondary" type="button" onClick={reset}><span aria-hidden="true">↻</span> Nueva conversación</button></header>
      <div className="chat-body">
        {error && <Notice tone="error">{error}</Notice>}
        {answer && <div className="chat-messages" aria-live="polite">
          <div className="chat-message chat-message--user"><span className="chat-message-avatar">♙</span><div><p>{submittedQuestion}</p><small>Consulta enviada</small></div></div>
          <article className="chat-message chat-message--assistant"><span className="feature-icon chat-bot-icon">♧</span><div className="chat-answer"><FormattedAnswer text={answer.answer} citationPrefix="chat" />{answer.sources.length > 0 && <div className="chat-source"><span aria-hidden="true">▤</span><div><strong>Fuentes consultadas</strong><p className="source-hint">Cada etiqueta, como F{answer.sources[0].id}, identifica la fuente que respalda una afirmación.</p><SourceList sources={answer.sources} citationPrefix="chat" /></div></div>}<small>{answer.mode === 'ai' ? 'Respuesta asistida por IA y basada en fuentes disponibles.' : 'Respuesta limitada a la evidencia disponible.'}</small></div></article>
        </div>}
        {loading && <p className="chat-loading">El asistente está revisando las fuentes…</p>}
        <div className="chat-compose"><textarea value={question} maxLength={1000} onChange={(event) => setQuestion(event.target.value)} placeholder="Escribe tu pregunta aquí..." aria-label="Escribe tu pregunta" onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void ask() } }} /><button className="chat-send" type="button" onClick={ask} disabled={loading || !question.trim()} aria-label={loading ? 'Consultando' : 'Enviar pregunta'}>{loading ? '…' : '➤'}</button></div>
        <p className="privacy-note">La información proporcionada se basa en fuentes oficiales. Te recomendamos siempre verificar en los documentos originales.</p>
      </div>
    </section>
  </main>
}
