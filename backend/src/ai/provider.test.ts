import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../config.js', () => ({
  config: {
    AI_API_KEY: 'test-key',
    AI_BASE_URL: 'https://example.test/v1/',
    AI_MODEL: 'test-model',
    AI_REQUEST_TIMEOUT: 1000,
  },
}))

import { generateAnswer } from './provider.js'
import { AppError } from '../errors.js'

describe('errores del proveedor de IA', () => {
  afterEach(() => vi.unstubAllGlobals())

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

  it('no modifica excepciones de aplicación existentes', async () => {
    const appError = new AppError(400, 'OUT_OF_SCOPE', 'Fuera de alcance.')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(appError))

    await expect(generateAnswer('pregunta', 'contexto')).rejects.toBe(appError)
  })
})
