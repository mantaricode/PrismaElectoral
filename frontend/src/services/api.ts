import type { AIAnswer, Candidate, CandidateProfile, Topic } from '../types'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    })
  } catch {
    throw new Error('No fue posible conectar con el servicio. Verifica que el backend esté ejecutándose.')
  }
  const body: unknown = await response.json()
  if (!response.ok) {
    if (typeof body === 'object' && body !== null && 'error' in body) {
      const error = body.error
      if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
        throw new Error(error.message)
      }
    }
    throw new Error('Ocurrió un error inesperado.')
  }
  return body as T
}

export const api = {
  candidates: (search = '') => request<Candidate[]>(`/candidates${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  candidate: (id: number) => request<CandidateProfile>(`/candidates/${id}`),
  topics: () => request<Topic[]>('/topics'),
  compare: (candidateIds: number[], topicIds: number[]) =>
    request<AIAnswer>('/comparisons', {
      method: 'POST',
      body: JSON.stringify({ candidateIds, topicIds }),
    }),
  askCandidate: (id: number, question: string) =>
    request<AIAnswer>(`/ai/candidates/${id}/questions`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  askQuestion: (question: string) =>
    request<AIAnswer>('/ai/questions', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  askComparison: (candidateIds: number[], topicIds: number[], question: string) =>
    request<AIAnswer>('/ai/comparisons/questions', {
      method: 'POST',
      body: JSON.stringify({ candidateIds, topicIds, question }),
    }),
}
