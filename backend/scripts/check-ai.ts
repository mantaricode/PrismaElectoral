import { performance } from 'node:perf_hooks'
import { config } from '../src/config.js'
import {
  classifyHttpFailure,
  describeFailure,
  extractModelNames,
  extractProviderErrorMessage,
  parseCheckAiArgs,
  redactSecrets,
  truncateErrorBody,
} from '../src/extraction/checkAiSupport.js'

const CHAT_TIMEOUT_MS = 30_000
const RETRY_DELAY_MS = 60_000
const MAX_OUTPUT_TOKENS = 16
const baseUrl = config.AI_BASE_URL.replace(/\/+$/, '')
const compatibleUrl = new URL(baseUrl)
const nativeBaseUrl = `${compatibleUrl.origin}/v1beta`
const modelsEndpoint = `${baseUrl}/models`

type DiagnosticMode = 'plain' | 'json' | 'reasoning-low' | 'native-plain'

type AttemptResult = {
  attempt: number
  status: 'OK' | 'ERROR'
  category: string
  latencyMs: number
  httpStatus: number | null
  retryAfter: string | null
  usage: unknown
  error?: string
}

function providerError(responseText: string) {
  let payload: unknown
  try {
    payload = JSON.parse(responseText) as unknown
  } catch {
    return truncateErrorBody(redactSecrets(responseText, config.AI_API_KEY))
  }

  const message = extractProviderErrorMessage(payload)
  if (message) return truncateErrorBody(redactSecrets(message, config.AI_API_KEY))
  return truncateErrorBody(redactSecrets(responseText, config.AI_API_KEY))
}

function endpointFor(mode: DiagnosticMode, model: string) {
  if (mode === 'native-plain') {
    return `${nativeBaseUrl}/models/${encodeURIComponent(model)}:generateContent`
  }
  return `${baseUrl}/chat/completions`
}

function requestBodyFor(mode: DiagnosticMode, model: string) {
  if (mode === 'native-plain') {
    return {
      contents: [{ parts: [{ text: 'Hola' }] }],
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
    }
  }

  const body: Record<string, unknown> = {
    model,
    max_tokens: MAX_OUTPUT_TOKENS,
    messages: [{ role: 'user', content: 'Hola' }],
  }
  if (mode === 'json') body.response_format = { type: 'json_object' }
  if (mode === 'reasoning-low') body.reasoning_effort = 'low'
  return body
}

function responseContent(mode: DiagnosticMode, payload: unknown) {
  if (!payload || typeof payload !== 'object') return null
  if (mode === 'native-plain') {
    if (!('candidates' in payload) || !Array.isArray(payload.candidates)) return null
    const candidate = payload.candidates[0]
    if (!candidate || typeof candidate !== 'object' ||
        !('content' in candidate) || !candidate.content ||
        typeof candidate.content !== 'object' ||
        !('parts' in candidate.content) || !Array.isArray(candidate.content.parts)) return null
    return candidate.content.parts
      .filter((part: unknown): part is { text: string } =>
        Boolean(part && typeof part === 'object' && 'text' in part && typeof part.text === 'string'))
      .map((part: { text: string }) => part.text)
      .join('')
  }
  if (!('choices' in payload) || !Array.isArray(payload.choices)) return null
  const message = payload.choices[0]?.message
  return message && typeof message === 'object' &&
    'content' in message && typeof message.content === 'string'
    ? message.content
    : null
}

function responseUsage(mode: DiagnosticMode, payload: unknown) {
  if (!payload || typeof payload !== 'object') return null
  if (mode === 'native-plain') {
    return 'usageMetadata' in payload ? payload.usageMetadata : null
  }
  return 'usage' in payload ? payload.usage : null
}

function isValidJson(value: string | null) {
  if (value === null) return false
  try {
    const parsed: unknown = JSON.parse(value)
    return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed))
  } catch {
    return false
  }
}

async function runAttempt(
  mode: DiagnosticMode,
  model: string,
  endpoint: string,
  body: string,
  attempt: number,
): Promise<AttemptResult> {
  const controller = new AbortController()
  const startedAt = performance.now()
  const timeout = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS)
  let httpStatus: number | null = null
  let retryAfter: string | null = null

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: mode === 'native-plain'
        ? {
            'Content-Type': 'application/json',
            'x-goog-api-key': config.AI_API_KEY!,
          }
        : {
            Authorization: `Bearer ${config.AI_API_KEY}`,
            'Content-Type': 'application/json',
          },
      signal: controller.signal,
      body,
    })
    httpStatus = response.status
    retryAfter = response.headers.get('retry-after')
    const responseText = await response.text()
    const latencyMs = Math.round(performance.now() - startedAt)

    if (!response.ok) {
      const failure = describeFailure(classifyHttpFailure(response.status))
      return {
        attempt,
        status: 'ERROR',
        category: failure,
        latencyMs,
        httpStatus,
        retryAfter,
        usage: null,
        error: providerError(responseText),
      }
    }

    let payload: unknown
    try {
      payload = JSON.parse(responseText) as unknown
    } catch {
      return {
        attempt,
        status: 'ERROR',
        category: 'respuesta del proveedor no JSON',
        latencyMs,
        httpStatus,
        retryAfter,
        usage: null,
        error: 'El cuerpo de respuesta no es JSON válido.',
      }
    }

    const content = responseContent(mode, payload)
    if (content === null) {
      return {
        attempt,
        status: 'ERROR',
        category: 'respuesta sin texto',
        latencyMs,
        httpStatus,
        retryAfter,
        usage: responseUsage(mode, payload),
        error: 'La respuesta no contiene texto generado.',
      }
    }

    if (mode === 'json' && !isValidJson(content)) {
      return {
        attempt,
        status: 'ERROR',
        category: 'salida no JSON',
        latencyMs,
        httpStatus,
        retryAfter,
        usage: responseUsage(mode, payload),
        error: 'El contenido generado no es un objeto JSON.',
      }
    }

    return {
      attempt,
      status: 'OK',
      category: 'respuesta recibida',
      latencyMs,
      httpStatus,
      retryAfter,
      usage: responseUsage(mode, payload),
    }
  } catch (error) {
    const latencyMs = Math.round(performance.now() - startedAt)
    const timeoutError = error instanceof Error && error.name === 'AbortError'
    return {
      attempt,
      status: 'ERROR',
      category: timeoutError ? 'timeout' : describeFailure('network-error'),
      latencyMs,
      httpStatus,
      retryAfter,
      usage: null,
      error: timeoutError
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
  const response = await fetch(modelsEndpoint, {
    headers: { Authorization: `Bearer ${config.AI_API_KEY}` },
    signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
  })
  const responseText = await response.text()
  if (!response.ok) throw new Error(providerError(responseText))

  const payload: unknown = JSON.parse(responseText)
  const names = extractModelNames(payload)
  if (names.length === 0) throw new Error('El endpoint no devolvió nombres de modelos.')
  for (const name of names) {
    console.log(`${name}${name === config.AI_MODEL ? ' (AI_MODEL)' : ''}`)
  }
}

async function main() {
  const options = parseCheckAiArgs(process.argv.slice(2), config.AI_MODEL)
  if (!config.AI_API_KEY) throw new Error('AI_API_KEY no está configurada en backend/.env.')
  if (options.listModels) {
    await listModels()
    return
  }

  const mode = options.mode as DiagnosticMode
  const endpoint = endpointFor(mode, options.model)
  const body = JSON.stringify(requestBodyFor(mode, options.model))
  const host = new URL(endpoint).host
  console.log(JSON.stringify({
    mode,
    model: options.model,
    endpoint,
    host,
    requestBodyExact: body,
    authorizationHeaderOmitted: true,
    timeoutPerAttemptMs: CHAT_TIMEOUT_MS,
    intervalBetweenAttemptsMs: RETRY_DELAY_MS,
  }, null, 2))

  const attempts: AttemptResult[] = []
  for (let attempt = 1; attempt <= options.attempts; attempt += 1) {
    attempts.push(await runAttempt(mode, options.model, endpoint, body, attempt))
    if (attempt < options.attempts) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    }
  }

  console.log(JSON.stringify({
    mode,
    model: options.model,
    endpoint,
    host,
    attempts,
  }, null, 2))
  if (attempts.every(({ status }) => status === 'ERROR')) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error instanceof Error
    ? truncateErrorBody(redactSecrets(error.message, config.AI_API_KEY))
    : 'Error desconocido en check:ai.')
  process.exitCode = 1
})
