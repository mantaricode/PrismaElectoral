import { performance } from 'node:perf_hooks'
import { z } from 'zod'
import { config } from '../src/config.js'
import {
  classifyHttpFailure,
  describeFailure,
  extractModelNames,
  parseCheckAiArgs,
  redactSecrets,
  responseFormatResult,
  truncateErrorBody,
} from '../src/extraction/checkAiSupport.js'

const responseSchema = z.object({ ok: z.literal(true) }).strict()
const responseFormat = { type: 'json_object' } as const
const CHAT_TIMEOUT_MS = 30_000
const RETRY_DELAY_MS = 30_000
const baseUrl = config.AI_BASE_URL.replace(/\/+$/, '')
const chatEndpoint = `${baseUrl}/chat/completions`
const modelsEndpoint = `${baseUrl}/models`
const host = new URL(chatEndpoint).host

type AttemptResult = {
  status: 'OK' | 'ERROR'
  category: string
  latencyMs: number
  responseFormatJsonObject: 'sí' | 'no' | 'no confirmado'
  httpStatus?: number
  error?: string
}

function providerError(responseText: string) {
  let payload: unknown
  try {
    payload = JSON.parse(responseText) as unknown
  } catch {
    return truncateErrorBody(responseText)
  }

  if (payload && typeof payload === 'object' && 'error' in payload) {
    const error = payload.error
    const message = error && typeof error === 'object' && 'message' in error &&
      typeof error.message === 'string'
      ? error.message
      : JSON.stringify(error)
    return truncateErrorBody(redactSecrets(message, config.AI_API_KEY))
  }
  if (payload && typeof payload === 'object' && 'message' in payload &&
      typeof payload.message === 'string') {
    return truncateErrorBody(redactSecrets(payload.message, config.AI_API_KEY))
  }
  return truncateErrorBody(redactSecrets(responseText, config.AI_API_KEY))
}

function parseValidJsonContent(responseText: string) {
  try {
    const payload: unknown = JSON.parse(responseText)
    if (!payload || typeof payload !== 'object' ||
        !('choices' in payload) || !Array.isArray(payload.choices)) return false
    const content = payload.choices[0]?.message?.content
    if (typeof content !== 'string') return false
    return responseSchema.safeParse(JSON.parse(content) as unknown).success
  } catch {
    return false
  }
}

async function checkModel(model: string): Promise<AttemptResult> {
  const controller = new AbortController()
  const startedAt = performance.now()
  const timeout = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS)
  try {
    const response = await fetch(chatEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.AI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        response_format: responseFormat,
        messages: [
          { role: 'system', content: 'Responde únicamente con JSON válido.' },
          { role: 'user', content: '{"ok":true}' },
        ],
      }),
    })
    const responseText = await response.text()
    const latencyMs = Math.round(performance.now() - startedAt)
    const validJson = response.ok && parseValidJsonContent(responseText)
    const formatResult = responseFormatResult(
      response.status,
      validJson,
      providerError(responseText),
    )

    if (!response.ok) {
      const kind = classifyHttpFailure(response.status)
      return {
        status: 'ERROR',
        category: describeFailure(kind),
        latencyMs,
        responseFormatJsonObject: formatResult === 'supported'
          ? 'sí' : formatResult === 'rejected' ? 'no' : 'no confirmado',
        httpStatus: response.status,
        error: providerError(responseText),
      }
    }

    if (!validJson) {
      return {
        status: 'ERROR',
        category: 'respuesta JSON inválida',
        latencyMs,
        responseFormatJsonObject: formatResult === 'rejected' ? 'no' : 'no confirmado',
        httpStatus: response.status,
        error: 'La respuesta no cumplió el JSON mínimo { "ok": true }.',
      }
    }

    return {
      status: 'OK',
      category: 'conexión y JSON válidos',
      latencyMs,
      responseFormatJsonObject: 'sí',
      httpStatus: response.status,
    }
  } catch (error) {
    const latencyMs = Math.round(performance.now() - startedAt)
    const isTimeout = error instanceof Error && error.name === 'AbortError'
    return {
      status: 'ERROR',
      category: isTimeout ? describeFailure('timeout') : describeFailure('network-error'),
      latencyMs,
      responseFormatJsonObject: 'no confirmado',
      error: isTimeout
        ? `Timeout tras ${CHAT_TIMEOUT_MS} ms.`
        : error instanceof Error
          ? truncateErrorBody(redactSecrets(error.message, config.AI_API_KEY))
          : 'Error de red desconocido.',
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function listModels() {
  if (!config.AI_API_KEY) {
    throw new Error('AI_API_KEY no está configurada en backend/.env.')
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS)
  let response: Response
  let responseText: string
  try {
    response = await fetch(modelsEndpoint, {
      headers: { Authorization: `Bearer ${config.AI_API_KEY}` },
      signal: controller.signal,
    })
    responseText = await response.text()
  } catch (error) {
    const message = error instanceof Error && error.name === 'AbortError'
      ? `Timeout tras ${CHAT_TIMEOUT_MS} ms al listar modelos.`
      : error instanceof Error
        ? truncateErrorBody(redactSecrets(error.message, config.AI_API_KEY))
        : 'Error de red desconocido al listar modelos.'
    throw new Error(message)
  } finally {
    clearTimeout(timeout)
  }

  if (!response.ok) {
    const kind = classifyHttpFailure(response.status)
    throw new Error(
      `${describeFailure(kind)} (HTTP ${response.status}): ${providerError(responseText)}`,
    )
  }

  let payload: unknown
  try {
    payload = JSON.parse(responseText) as unknown
  } catch {
    throw new Error('El endpoint de modelos devolvió una respuesta no JSON.')
  }

  const names = extractModelNames(payload)
  if (names.length === 0) throw new Error('El endpoint no devolvió nombres de modelos.')

  for (const name of names) {
    const selected = name === config.AI_MODEL ? ' (AI_MODEL)' : ''
    console.log(`${name}${selected}`)
  }
}

function report(results: readonly AttemptResult[], model: string) {
  const succeeded = results.some(({ status }) => status === 'OK')
  console.log(JSON.stringify({
    status: succeeded ? 'OK' : 'ERROR',
    model,
    host,
    apiKeyConfigured: Boolean(config.AI_API_KEY),
    responseFormat: 'json_object',
    attempts: results.map((result, index) => ({ attempt: index + 1, ...result })),
  }, null, 2))
}

async function main() {
  let options
  try {
    options = parseCheckAiArgs(process.argv.slice(2), config.AI_MODEL)
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Argumentos inválidos.')
    process.exitCode = 2
    return
  }

  if (options.listModels) {
    try {
      await listModels()
    } catch (error) {
      console.error(error instanceof Error
        ? truncateErrorBody(redactSecrets(error.message, config.AI_API_KEY))
        : 'Error desconocido al listar modelos.')
      process.exitCode = 1
    }
    return
  }

  if (!config.AI_API_KEY) {
    report([{
      status: 'ERROR',
      category: 'configuración',
      latencyMs: 0,
      responseFormatJsonObject: 'no confirmado',
      error: 'AI_API_KEY no está configurada en backend/.env.',
    }], options.model)
    process.exitCode = 1
    return
  }

  const results: AttemptResult[] = []
  for (let attempt = 1; attempt <= options.attempts; attempt += 1) {
    const result = await checkModel(options.model)
    results.push(result)
    if (result.status === 'OK') break
    if (attempt < options.attempts) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    }
  }
  report(results, options.model)
  if (results.every(({ status }) => status === 'ERROR')) process.exitCode = 1
}

main().catch((error: unknown) => {
  report([{
    status: 'ERROR',
    category: 'error inesperado',
    latencyMs: 0,
    responseFormatJsonObject: 'no confirmado',
    error: error instanceof Error
      ? truncateErrorBody(redactSecrets(error.message, config.AI_API_KEY))
      : 'Error desconocido.',
  }], config.AI_MODEL)
  process.exitCode = 1
})
