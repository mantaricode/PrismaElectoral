import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../components/atoms/Button'
import { Notice } from '../components/atoms/Notice'
import { ApiRequestError, api } from '../services/api'

type AuthStatus = 'checking' | 'anonymous' | 'authenticated'

export function AdminPage() {
  const [status, setStatus] = useState<AuthStatus>('checking')
  const [credential, setCredential] = useState('')
  const [csrfToken, setCsrfToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api.adminSession({ signal: controller.signal })
      .then((session) => {
        setCsrfToken(session.csrfToken)
        setStatus('authenticated')
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setStatus('anonymous')
        if (!(cause instanceof ApiRequestError && cause.status === 401)) {
          setError(cause instanceof Error ? cause.message : 'No fue posible consultar la sesión.')
        }
      })
    return () => controller.abort()
  }, [])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const session = await api.adminLogin(credential)
      setCsrfToken(session.csrfToken)
      setStatus('authenticated')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No fue posible iniciar sesión.')
    } finally {
      setCredential('')
      setLoading(false)
    }
  }

  async function logout() {
    setLoading(true)
    setError('')
    try {
      await api.adminLogout(csrfToken)
      setStatus('anonymous')
      setCsrfToken('')
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === 401) {
        setStatus('anonymous')
        setCsrfToken('')
      } else {
        setError(cause instanceof Error ? cause.message : 'No fue posible cerrar la sesión.')
      }
    } finally {
      setLoading(false)
    }
  }

  return <main className="page-shell">
    <header className="page-heading">
      <p className="eyebrow">ACCESO RESTRINGIDO</p>
      <h1>Administración</h1>
      <p>Inicia una sesión segura para habilitar las funciones administrativas.</p>
    </header>
    {error && <Notice tone="error">{error}</Notice>}
    {status === 'checking' && <p className="loading">Comprobando la sesión…</p>}
    {status === 'anonymous' && <section className="content-card admin-card">
      <h2>Iniciar sesión</h2>
      <form onSubmit={(event) => void login(event)}>
        <label className="admin-credential"><span>Credencial administrativa</span>
          <input
            type="password"
            name="credential"
            autoComplete="off"
            value={credential}
            onChange={(event) => setCredential(event.target.value)}
            required
            maxLength={4096}
          />
        </label>
        <Button type="submit" disabled={loading || !credential}>
          {loading ? 'Verificando…' : 'Iniciar sesión'}
        </Button>
      </form>
      <p className="muted">La credencial se mantiene solo en memoria durante el intento y no se guarda en el navegador.</p>
    </section>}
    {status === 'authenticated' && <section className="content-card admin-card">
      <h2>Sesión activa</h2>
      <p>La sesión administrativa está autenticada. Las funciones de edición aún no están disponibles en esta pantalla.</p>
      <Button variant="secondary" onClick={() => void logout()} disabled={loading}>
        {loading ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </Button>
    </section>}
  </main>
}
