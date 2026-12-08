import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { JsonResponseTruncatedError } from './truncationError.js'

vi.mock('../config.js', () => ({
  config: {
    AI_API_KEY: 'test-key',
    AI_BASE_URL: 'https://example.test/v1/',
    AI_MODEL: 'default-model',
    AI_REQUEST_TIMEOUT: 25,
  },
}))

import {
  HTTP_503_BACKOFF_MS,
  MAX_BLOCK_REQUESTS,
  MAX_JSON_VALIDATION_RETRIES,
  PLAN_REQUEST_RETRY_BUDGET,
  requestValidatedJson,
} from './aiJson.js'

const responseSchema = z.object({ ok: z.literal(true) })

describe('solicitudes JSON para extracción de planes', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reintenta HTTP 503 con esperas de 30, 60 y 120 segundos y usa el modelo elegido', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' } }],
      }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const wait = vi.fn().mockResolvedValue(undefined)
    const directory = await mkdtemp(join(tmpdir(), 'plan-json-retry-'))
    const rawLogPath = join(directory, 'responses.jsonl')

    const result = await requestValidatedJson({
      schema: responseSchema,
      model: 'gemini-3.5-flash-lite',
      systemPrompt: 'system',
      userPrompt: 'user',
      rawLogPath,
      auditContext: { bloque: 3 },
    }, { fetch: fetchMock, wait })
    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(4)
    const body = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string) as { model: string }
    expect(body.model).toBe('gemini-3.5-flash-lite')
    expect(wait.mock.calls.map(([delay]) => delay)).toEqual([...HTTP_503_BACKOFF_MS])
    expect(await readFile(rawLogPath, 'utf8')).toContain('"rawResponse":"busy"')
    await rm(directory, { recursive: true, force: true })
  })

  it('incluye el intento inicial, reintentos 503 y reintentos de validación en el presupuesto máximo', async () => {
    expect(PLAN_REQUEST_RETRY_BUDGET).toEqual({
      initialCalls: 1,
      serviceUnavailable503Retries: 3,
      validationRetries: 2,
      maxCallsPerRequest: 6,
    })
    expect(MAX_BLOCK_REQUESTS).toBe(
      1 + HTTP_503_BACKOFF_MS.length + MAX_JSON_VALIDATION_RETRIES,
    )

    const invalid = new Response(JSON.stringify({
      choices: [{ message: { content: '{"ok":false}' } }],
    }), { status: 200 })
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(invalid.clone())
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(invalid.clone())
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' } }],
      }), { status: 200 }))
    const wait = vi.fn().mockResolvedValue(undefined)
    const directory = await mkdtemp(join(tmpdir(), 'plan-json-retry-budget-'))

    await expect(requestValidatedJson({
      schema: responseSchema,
      systemPrompt: 'system',
      userPrompt: 'user',
      rawLogPath: join(directory, 'responses.jsonl'),
      auditContext: { bloque: 4 },
    }, { fetch: fetchMock, wait })).resolves.toEqual({ ok: true })

    expect(fetchMock).toHaveBeenCalledTimes(6)
    expect(wait.mock.calls.map(([delay]) => delay)).toEqual([
      1_000,
      ...HTTP_503_BACKOFF_MS.slice(0, 1),
      2_000,
      ...HTTP_503_BACKOFF_MS.slice(1),
    ])
    await rm(directory, { recursive: true, force: true })
  })

  it('configura cada timeout desde AI_REQUEST_TIMEOUT', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: '{"ok":true}' } }],
    }), { status: 200 }))
    const directory = await mkdtemp(join(tmpdir(), 'plan-json-timeout-'))
    await requestValidatedJson({
      schema: responseSchema,
      systemPrompt: 'system',
      userPrompt: 'user',
      rawLogPath: join(directory, 'responses.jsonl'),
      auditContext: { bloque: 1 },
    }, { fetch: fetchMock })

    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 25)
    await rm(directory, { recursive: true, force: true })
  })

  it('cambia la petición de reparación e incluye error y formato exacto', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":false}' } }],
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' } }],
      }), { status: 200 }))
    const directory = await mkdtemp(join(tmpdir(), 'plan-json-repair-'))

    await requestValidatedJson({
      schema: responseSchema,
      systemPrompt: 'system',
      userPrompt: 'user',
      expectedFormat: '{"propuestas":[...]}',
      rawLogPath: join(directory, 'responses.jsonl'),
      auditContext: { bloque: 3 },
    }, { fetch: fetchMock, wait: vi.fn().mockResolvedValue(undefined) })

    const firstBody = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)
    const secondBody = JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)
    expect(secondBody.messages[1].content).toContain('No repitas la respuesta anterior')
    expect(secondBody.messages[1].content).toContain('Errores de validación')
    expect(secondBody.messages[1].content).toContain('Formato exacto esperado: {"propuestas":[...]}')
    expect(secondBody.messages[1].content).not.toBe(firstBody.messages[1].content)
    await rm(directory, { recursive: true, force: true })
  })

  it('limita la validación a dos reintentos además de la petición inicial', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockImplementation(async () => new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":false}' } }],
      }), { status: 200 }))
    const directory = await mkdtemp(join(tmpdir(), 'plan-json-validation-limit-'))

    await expect(requestValidatedJson({
      schema: responseSchema,
      systemPrompt: 'system',
      userPrompt: 'user',
      expectedFormat: '{"ok":true}',
      rawLogPath: join(directory, 'responses.jsonl'),
      auditContext: { bloque: 3 },
    }, { fetch: fetchMock, wait: vi.fn().mockResolvedValue(undefined) }))
      .rejects.toThrow('Respuesta rechazada tras 3 validaciones')

    expect(fetchMock).toHaveBeenCalledTimes(3)
    await rm(directory, { recursive: true, force: true })
  })

  it('propaga finish_reason=length como truncamiento sin repetir la misma petición', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ finish_reason: 'length', message: { content: '{"ok":true}' } }],
    }), { status: 200 }))
    const directory = await mkdtemp(join(tmpdir(), 'plan-json-truncated-'))

    await expect(requestValidatedJson({
      schema: responseSchema,
      systemPrompt: 'system',
      userPrompt: 'user',
      rawLogPath: join(directory, 'responses.jsonl'),
      auditContext: { bloque: 3 },
    }, { fetch: fetchMock }))
      .rejects.toBeInstanceOf(JsonResponseTruncatedError)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    await rm(directory, { recursive: true, force: true })
  })

  it('detiene reintentos antes de superar el presupuesto global de llamadas', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValue(new Response('busy', { status: 503 }))
    const directory = await mkdtemp(join(tmpdir(), 'plan-json-budget-'))
    let requests = 0

    await expect(requestValidatedJson({
      schema: responseSchema,
      systemPrompt: 'system',
      userPrompt: 'user',
      rawLogPath: join(directory, 'responses.jsonl'),
      auditContext: { bloque: 3 },
      onRequest: () => {
        requests += 1
        if (requests > 1) throw new Error('Se alcanzó el límite de 1 llamada.')
      },
    }, { fetch: fetchMock, wait: vi.fn().mockResolvedValue(undefined) }))
      .rejects.toThrow('Se alcanzó el límite de 1 llamada')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    await rm(directory, { recursive: true, force: true })
  })

  it('respeta el máximo menor de llamadas solicitado por una extracción', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockImplementation(async () => new Response('busy', { status: 503 }))
    const directory = await mkdtemp(join(tmpdir(), 'party-json-call-limit-'))

    await expect(requestValidatedJson({
      schema: responseSchema,
      systemPrompt: 'system',
      userPrompt: 'user',
      maxCalls: 3,
      rawLogPath: join(directory, 'responses.jsonl'),
      auditContext: { bloque: 1 },
    }, { fetch: fetchMock, wait: vi.fn().mockResolvedValue(undefined) }))
      .rejects.toThrow('El proveedor de IA respondió HTTP 503.')

    expect(fetchMock).toHaveBeenCalledTimes(3)
    await rm(directory, { recursive: true, force: true })
  })
})
