import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'

vi.mock('../config.js', () => ({
  config: {
    AI_API_KEY: 'test-key',
    AI_BASE_URL: 'https://example.test/v1/',
    AI_MODEL: 'default-model',
    AI_REQUEST_TIMEOUT: 25,
  },
}))

import { HTTP_503_BACKOFF_MS, requestValidatedJson } from './aiJson.js'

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
})
