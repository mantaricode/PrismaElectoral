import { appendFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { ZodType } from 'zod'
import { config } from '../config.js'
import { JsonResponseTruncatedError } from './truncationError.js'

export const HTTP_503_BACKOFF_MS = [30_000, 60_000, 120_000] as const
export const MAX_JSON_VALIDATION_RETRIES = 2
export const MAX_JSON_ATTEMPTS = 1 + MAX_JSON_VALIDATION_RETRIES
export const MAX_BLOCK_REQUESTS =
  1 + HTTP_503_BACKOFF_MS.length + MAX_JSON_VALIDATION_RETRIES
export const PLAN_REQUEST_RETRY_BUDGET = {
  initialCalls: 1,
  serviceUnavailable503Retries: HTTP_503_BACKOFF_MS.length,
  validationRetries: MAX_JSON_VALIDATION_RETRIES,
  maxCallsPerRequest: MAX_BLOCK_REQUESTS,
} as const

export type JsonCallOptions<T> = {
  schema: ZodType<T>
  model?: string
  systemPrompt: string
  userPrompt: string
  parseContent?: (content: string) => unknown
  expectedFormat?: string
  maxCalls?: number
  onRequest?: () => void
  rawLogPath: string
  auditContext: Record<string, string | number>
}

export type JsonRequestRuntime = {
  fetch: typeof fetch
  wait: (milliseconds: number) => Promise<void>
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function validationFeedback(issues: string[], expectedFormat?: string) {
  return [
    'No repitas la respuesta anterior. Corrige estos errores sin agregar datos no sustentados.',
    `Errores de validación: ${issues.join('; ')}`,
    expectedFormat ? `Formato exacto esperado: ${expectedFormat}` : '',
  ].filter(Boolean).join('\n')
}

async function logTransportError<T>(
  options: JsonCallOptions<T>,
  model: string,
  attempt: number,
  message: string,
) {
  await appendFile(options.rawLogPath, `${JSON.stringify({
    timestamp: new Date().toISOString(),
    model,
    ...options.auditContext,
    attempt,
    transportError: message,
  })}\n`, 'utf8')
}

export async function requestValidatedJson<T>(
  options: JsonCallOptions<T>,
  runtime: Partial<JsonRequestRuntime> = {},
): Promise<T> {
  if (!config.AI_API_KEY) throw new Error('AI_API_KEY no está configurada en el servidor.')
  await mkdir(dirname(options.rawLogPath), { recursive: true })

  const model = options.model ?? config.AI_MODEL
  const maxCalls = options.maxCalls ?? MAX_BLOCK_REQUESTS
  if (!Number.isInteger(maxCalls) || maxCalls < 1 || maxCalls > MAX_BLOCK_REQUESTS) {
    throw new Error(`maxCalls debe ser un entero entre 1 y ${MAX_BLOCK_REQUESTS}.`)
  }
  const fetchRequest = runtime.fetch ?? fetch
  const sleep = runtime.wait ?? wait
  let feedback: string | undefined
  let lastIssues: string[] = []
  let validationFailures = 0
  let serviceUnavailableRetries = 0
  let transientRetries = 0

  for (let attempt = 1; attempt <= maxCalls; attempt += 1) {
    options.onRequest?.()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), config.AI_REQUEST_TIMEOUT)
    let response: Response
    let responseText: string

    try {
      response = await fetchRequest(`${config.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.AI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: options.systemPrompt },
            { role: 'user', content: [options.userPrompt, feedback].filter(Boolean).join('\n\n') },
          ],
        }),
      })
      responseText = await response.text()
    } catch (error) {
      clearTimeout(timeout)
      const message = error instanceof Error && error.name === 'AbortError'
        ? `La llamada superó el timeout de ${config.AI_REQUEST_TIMEOUT} ms.`
        : 'Fallo de red al contactar al proveedor.'
      await logTransportError(options, model, attempt, message)
      lastIssues = [message]
      if (attempt < maxCalls) {
        await sleep(Math.min(attempt, 2) * 1000)
        continue
      }
      break
    } finally {
      clearTimeout(timeout)
    }

    await appendFile(options.rawLogPath, `${JSON.stringify({
      timestamp: new Date().toISOString(),
      model,
      ...options.auditContext,
      attempt,
      status: response.status,
      rawResponse: responseText,
    })}\n`, 'utf8')

    if (!response.ok) {
      lastIssues = [`El proveedor respondió HTTP ${response.status}.`]
      if (response.status === 503 && serviceUnavailableRetries < HTTP_503_BACKOFF_MS.length &&
          attempt < maxCalls) {
        const delay = HTTP_503_BACKOFF_MS[serviceUnavailableRetries]!
        serviceUnavailableRetries += 1
        await sleep(delay)
        continue
      }
      if ((response.status >= 500 || response.status === 429) &&
          attempt < maxCalls && transientRetries < 2) {
        transientRetries += 1
        await sleep(transientRetries * 1000)
        continue
      }
      throw new Error(`El proveedor de IA respondió HTTP ${response.status}.`)
    }

    let issues: string[] = []
    let payload: unknown
    try {
      payload = JSON.parse(responseText) as unknown
    } catch {
      issues = ['La respuesta del proveedor no es JSON válido.']
    }

    if (issues.length === 0 && payload && typeof payload === 'object' &&
        'choices' in payload && Array.isArray(payload.choices)) {
      const choice = payload.choices[0]
      const message = choice && typeof choice === 'object' && 'message' in choice
        ? choice.message
        : null
      const finishReason = choice && typeof choice === 'object' && 'finish_reason' in choice
        ? choice.finish_reason
        : null
      if (finishReason === 'length') {
        throw new JsonResponseTruncatedError(
          'El proveedor terminó la respuesta por límite de salida (finish_reason=length).',
        )
      }
      const content = message && typeof message === 'object' && 'content' in message
        ? message.content
        : null
      if (typeof content !== 'string') {
        issues = ['La respuesta no contiene texto JSON en choices[0].message.content.']
      } else {
        let decoded: unknown
        let contentDecoded = false
        try {
          decoded = options.parseContent
            ? options.parseContent(content)
            : JSON.parse(content) as unknown
          contentDecoded = true
        } catch (error) {
          if (error instanceof JsonResponseTruncatedError) throw error
          issues = [error instanceof Error
            ? error.message
            : 'El contenido generado no es JSON válido.']
        }
        if (contentDecoded) {
          const parsed = options.schema.safeParse(decoded)
          if (parsed.success) return parsed.data
          issues = parsed.error.issues.map((issue) =>
            `${issue.path.join('.') || 'raíz'}: ${issue.message}`,
          )
        }
      }
    } else if (issues.length === 0) {
      issues = ['El proveedor devolvió una estructura de Chat Completions inválida.']
    }

    validationFailures += 1
    lastIssues = issues
    if (validationFailures >= MAX_JSON_ATTEMPTS) {
      throw new Error(`Respuesta rechazada tras ${MAX_JSON_ATTEMPTS} validaciones: ${lastIssues.join('; ')}`)
    }
    feedback = validationFeedback(lastIssues, options.expectedFormat)
    if (attempt < maxCalls) {
      await sleep(Math.min(validationFailures, 2) * 1000)
    }
  }

  throw new Error(`Respuesta rechazada tras ${maxCalls} llamadas: ${lastIssues.join('; ')}`)
}
