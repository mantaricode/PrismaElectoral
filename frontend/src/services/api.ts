import type {
  AdminSessionResponse, AIAnswer, Candidacy, CandidacyProfile, DocumentaryConflict, PaginatedResponse,
  PartyCatalogFilters, PartyCatalogItem, PoliticalParty, SourceCatalogFilters,
  SourceCatalogItem, SourceDetail, Topic,
} from '../types'

const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001'
const API_BASE_URL = `${configuredBaseUrl.replace(/\/+$/, '')}/api`
const DEFAULT_TIMEOUT_MS = 15_000
const AI_TIMEOUT_MS = 100_000
const COMPARISON_TIMEOUT_MS = 190_000

type RequestOptions = {
  signal?: AbortSignal
  timeoutMs?: number
}

type ApiErrorBody = {
  error?: {
    code?: unknown
    message?: unknown
  }
}

export class ApiRequestError extends Error {
  public readonly status: number
  public readonly code: string

  constructor(
    message: string,
    status: number,
    code: string,
  ) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
  }
}

function isApiErrorBody(body: unknown): body is ApiErrorBody {
  return typeof body === 'object' && body !== null && 'error' in body
}

function defaultErrorMessage(status: number) {
  if (status === 400) return 'La solicitud contiene datos no válidos.'
  if (status === 401 || status === 403) return 'No tienes autorización para realizar esta solicitud.'
  if (status === 404) return 'No se encontró la información solicitada.'
  if (status === 409) return 'La solicitud entra en conflicto con el estado actual de los datos.'
  if (status === 429) return 'Se alcanzó el límite temporal de consultas. Espera un momento y vuelve a intentar.'
  if (status >= 500) return 'El servidor no pudo completar la solicitud. Inténtalo más tarde.'
  return 'Ocurrió un error inesperado al consultar el servicio.'
}

async function readJson(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined
  try {
    return await response.json() as unknown
  } catch {
    throw new ApiRequestError(
      'El servidor respondió con un formato que no se pudo interpretar.',
      response.status,
      'INVALID_RESPONSE',
    )
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController()
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  let timedOut = false
  const abortFromCaller = () => controller.abort(options.signal?.reason)
  if (options.signal?.aborted) abortFromCaller()
  else options.signal?.addEventListener('abort', abortFromCaller, { once: true })

  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  let response: Response
  let body: unknown
  try {
    const headers = new Headers(init.headers)
    headers.set('Accept', 'application/json')
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }

    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      signal: controller.signal,
    })
    body = await readJson(response)
  } catch (cause) {
    if (options.signal?.aborted) throw cause
    if (timedOut) {
      throw new ApiRequestError(
        'La solicitud tardó demasiado. Comprueba el servicio e inténtalo nuevamente.',
        408,
        'REQUEST_TIMEOUT',
      )
    }
    if (cause instanceof TypeError) {
      throw new ApiRequestError(
        'No fue posible conectar con el servicio. Verifica que el backend esté ejecutándose.',
        0,
        'API_UNAVAILABLE',
      )
    }
    throw cause
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abortFromCaller)
  }

  if (!response.ok) {
    const errorBody = isApiErrorBody(body) ? body.error : undefined
    const message = typeof errorBody?.message === 'string'
      ? errorBody.message
      : defaultErrorMessage(response.status)
    const code = typeof errorBody?.code === 'string'
      ? errorBody.code
      : `HTTP_${response.status}`
    throw new ApiRequestError(message, response.status, code)
  }
  return body as T
}

function get<T>(path: string, options?: RequestOptions) {
  return request<T>(path, { method: 'GET' }, options)
}

function post<T>(path: string, body: unknown, options?: RequestOptions) {
  return request<T>(path, {
    method: 'POST',
    body: JSON.stringify(body),
  }, { timeoutMs: AI_TIMEOUT_MS, ...options })
}

function queryString(params: Record<string, string | number | boolean | undefined>) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value))
  }
  const serialized = query.toString()
  return serialized ? `?${serialized}` : ''
}

export const api = {
  candidates: (search = '', options?: RequestOptions) => {
    const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''
    return get<Candidacy[]>(`/candidates${query}`, options)
  },
  presidentialCandidates: (options?: RequestOptions) =>
    get<Candidacy[]>('/candidates/presidential', options),
  candidate: async (id: number, options?: RequestOptions): Promise<CandidacyProfile> => {
    const [profile, conflicts] = await Promise.all([
      get<Omit<CandidacyProfile, 'conflicts'>>(`/candidates/${id}`, options),
      get< DocumentaryConflict[] >(`/candidates/${id}/conflicts`, options),
    ])
    return { ...profile, conflicts }
  },
  parties: (filters: PartyCatalogFilters = {}, options?: RequestOptions) =>
    get<PaginatedResponse<PartyCatalogItem>>(`/parties${queryString({ ...filters })}`, options),
  party: (id: number, options?: RequestOptions) => get<PoliticalParty>(`/parties/${id}`, options),
  topics: (options?: RequestOptions) => get<Topic[]>('/topics', options),
  sources: (filters: SourceCatalogFilters = {}, options?: RequestOptions) =>
    get<PaginatedResponse<SourceCatalogItem>>(`/sources${queryString({ ...filters })}`, options),
  source: (id: number, options?: RequestOptions) => get<SourceDetail>(`/sources/${id}`, options),
  adminLogin: (credential: string, options?: RequestOptions) =>
    request<AdminSessionResponse>('/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }, options),
  adminSession: (options?: RequestOptions) => get<AdminSessionResponse>('/admin/auth/me', options),
  adminLogout: (csrfToken: string, options?: RequestOptions) =>
    request<void>('/admin/auth/logout', {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({}),
    }, options),
  compare: (candidateIds: number[], topicIds: number[], options?: RequestOptions) =>
    post<AIAnswer>('/comparisons', { candidateIds, topicIds }, { timeoutMs: COMPARISON_TIMEOUT_MS, ...options }),
  askCandidate: (id: number, question: string, options?: RequestOptions) =>
    post<AIAnswer>(`/ai/candidates/${id}/questions`, { question }, options),
  askQuestion: (question: string, options?: RequestOptions) =>
    post<AIAnswer>('/ai/questions', { question }, options),
  askComparison: (candidateIds: number[], topicIds: number[], question: string, options?: RequestOptions) =>
    post<AIAnswer>('/ai/comparisons/questions', { candidateIds, topicIds, question }, options),
}
