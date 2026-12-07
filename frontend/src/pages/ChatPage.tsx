import { useEffect, useRef, useState } from 'react'
import { ApiRequestError, api } from '../services/api'
import { Notice } from '../components/atoms/Notice'
import { FormattedAnswer } from '../components/molecules/FormattedAnswer'
import { SourceList } from '../components/molecules/SourceList'
import type { AIAnswer } from '../types'

const noEvidenceMessage = 'No se encontró evidencia suficiente en las fuentes disponibles para responder esta consulta.'
const refusalMessage = 'Esta herramienta no recomienda votos. Puedes consultar la información documentada y tomar tu propia decisión.'

export function ChatPage() {
  const [question, setQuestion] = useState('')
  const [submittedQuestion, setSubmittedQuestion] = useState('')
  const [answer, setAnswer] = useState<AIAnswer | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [retryAvailable, setRetryAvailable] = useState(false)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const activeController = useRef<AbortController | null>(null)

  useEffect(() => () => activeController.current?.abort(), [])
  useEffect(() => {
    if (cooldownSeconds === 0) return
    const timer = window.setTimeout(() => setCooldownSeconds((seconds) => Math.max(0, seconds - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldownSeconds])

  async function submit(text: string) {
    const sentQuestion = text.trim()
    if (sentQuestion.length < 3 || cooldownSeconds > 0) return
    activeController.current?.abort()
    const controller = new AbortController()
    activeController.current = controller
    setSubmittedQuestion(sentQuestion)
    setLoading(true)
    setError('')
    setRetryAvailable(false)
    setAnswer(null)
    try {
      const response = await api.askQuestion(sentQuestion, { signal: controller.signal })
      setAnswer(response)
      setQuestion('')
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof ApiRequestError && cause.code === 'OUT_OF_SCOPE') {
        setError(refusalMessage)
      } else if (cause instanceof ApiRequestError && cause.status === 429) {
        setCooldownSeconds(60)
        setError('Se alcanzó el límite de 20 solicitudes por minuto. Espera antes de volver a consultar.')
      } else {
        setError('El proveedor de IA no pudo procesar la consulta. Puedes reintentar.')
        setRetryAvailable(true)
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
    setRetryAvailable(false)
    setCooldownSeconds(0)
  }

  return <main className="page-shell phase-page phase-chat-page">
    <header className="page-heading">
      <p className="eyebrow">CONSULTA DOCUMENTAL</p>
      <h1>Chat con IA</h1>
      <p>Pregunta sobre información electoral documentada. Las respuestas presentan las fuentes disponibles.</p>
    </header>
    <Notice>Esta herramienta no recomienda votos ni compara partidos con valoraciones.</Notice>
    <section className="phase-chat-panel">
      <header className="phase-chat-header">
        <h2>Consulta sobre las fuentes</h2>
        <button className="phase-button phase-button--outline" type="button" onClick={reset}>Nueva consulta</button>
      </header>
      <div className="phase-chat-content">
        {error && <Notice tone="error">{error}</Notice>}
        {answer && <div className="phase-chat-answer" aria-live="polite">
          <p><strong>Consulta:</strong> {submittedQuestion}</p>
          <h3>Respuesta</h3>
          <FormattedAnswer
            text={answer.evidenceAvailable ? answer.answer : noEvidenceMessage}
            citationPrefix="chat"
          />
          {answer.sources.length > 0 && <>
            <h3>Fuentes citadas</h3>
            <SourceList sources={answer.sources} citationPrefix="chat" />
          </>}
        </div>}
        {loading && <p className="loading" role="status">Consultando las fuentes…</p>}
        <form className="phase-chat-form" onSubmit={(event) => {
          event.preventDefault()
          void submit(question)
        }}>
          <label htmlFor="chat-question">Escribe una pregunta</label>
          <textarea
            id="chat-question"
            value={question}
            maxLength={1000}
            minLength={3}
            required
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Pregunta sobre propuestas o fuentes disponibles"
          />
          <div className="phase-chat-actions">
            <button className="phase-button phase-button--primary" type="submit" disabled={loading || question.trim().length < 3 || cooldownSeconds > 0}>
              {cooldownSeconds > 0 ? `Espera ${cooldownSeconds}s` : loading ? 'Consultando…' : 'Enviar pregunta'}
            </button>
            {retryAvailable && <button className="phase-button phase-button--outline" type="button" disabled={loading || cooldownSeconds > 0} onClick={() => void submit(submittedQuestion)}>
              Reintentar
            </button>}
          </div>
        </form>
        <p className="phase-limit-note" aria-live="polite">
          El servicio admite hasta 20 solicitudes por minuto; si se alcanza el límite, se indicará cuánto esperar.
        </p>
      </div>
    </section>
  </main>
}
