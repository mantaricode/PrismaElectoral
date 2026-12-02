import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../config.js', () => ({
  config: {
    AI_API_KEY: 'test-key',
    AI_BASE_URL: 'https://example.test/v1/',
    AI_MODEL: 'test-model',
    AI_REQUEST_TIMEOUT: 25,
  },
}))

import { generateAnswer } from './provider.js'
import { AppError } from '../errors.js'

describe('errores del proveedor de IA', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('explica el límite/cuota de Gemini sin exponer el cuerpo del proveedor', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('quota details', { status: 429 })))

    await expect(generateAnswer('pregunta', 'contexto')).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_PROVIDER_RATE_LIMITED',
      message: expect.stringContaining('revisa el uso y los límites del proyecto en Google AI Studio'),
    })
  })

  it('mantiene el error general para otros estados HTTP del proveedor', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('provider error', { status: 503 })))

    await expect(generateAnswer('pregunta', 'contexto')).rejects.toMatchObject({
      statusCode: 502,
      code: 'AI_PROVIDER_ERROR',
    })
  })

  it('informa explícitamente cuando la solicitud supera el timeout configurado', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn((_url: string, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    })))

    await expect(generateAnswer('pregunta', 'contexto')).rejects.toMatchObject({
      statusCode: 504,
      code: 'AI_TIMEOUT',
    })
    expect(errorLog).toHaveBeenCalledWith('AI provider request timed out:', expect.objectContaining({
      host: 'example.test',
      model: 'test-model',
      timeoutMs: 25,
    }))
  })

  it('no modifica excepciones de aplicación existentes', async () => {
    const appError = new AppError(400, 'OUT_OF_SCOPE', 'Fuera de alcance.')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(appError))

    await expect(generateAnswer('pregunta', 'contexto')).rejects.toBe(appError)
  })
})
