import { z } from 'zod'
import { config } from '../src/config.js'

const responseSchema = z.object({ ok: z.literal(true) }).strict()
const responseFormat = { type: 'json_object' } as const
const endpoint = `${config.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`
const endpointUrl = new URL(endpoint)
const displayEndpoint = `${endpointUrl.origin}${endpointUrl.pathname}`
let callsMade = 0

function redact(value: string) {
  let safeValue = value
  if (config.AI_API_KEY) safeValue = safeValue.split(config.AI_API_KEY).join('[REDACTED]')
  return safeValue
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:key|api_key|token|access_token)=)[^&\s]+/gi, '$1[REDACTED]')
}

function providerMessage(responseText: string, status: number) {
  let payload: unknown
  try {
    payload = JSON.parse(responseText) as unknown
  } catch {
    const body = redact(responseText.trim())
    return `HTTP ${status}; cuerpo: ${body ? body.slice(0, 2000) : 'vacío'}.`
  }

  if (payload && typeof payload === 'object') {
    const error = 'error' in payload ? payload.error : null
    if (error !== null && error !== undefined) {
      return `HTTP ${status}; ${redact(JSON.stringify(error))}`
    }
    if ('message' in payload && typeof payload.message === 'string') {
      return `HTTP ${status}; ${redact(payload.message)}`
    }
  }
  const body = redact(responseText.trim())
  return `HTTP ${status}; cuerpo: ${body ? body.slice(0, 2000) : 'vacío'}.`
}

function report(status: 'OK' | 'ERROR', error?: string, httpStatus?: number) {
  console.log(JSON.stringify({
    status,
    apiKeyConfigured: Boolean(config.AI_API_KEY),
    endpoint: displayEndpoint,
    model: config.AI_MODEL,
    responseFormat,
    callsMade,
    ...(httpStatus === undefined ? {} : { httpStatus }),
    ...(error === undefined ? {} : { error: redact(error) }),
  }, null, 2))
}

async function main() {
  if (!config.AI_API_KEY) {
    report('ERROR', 'AI_API_KEY no está configurada en backend/.env.')
    process.exitCode = 1
    return
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), config.AI_REQUEST_TIMEOUT)
  let response: Response
  callsMade += 1
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.AI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.AI_MODEL,
        temperature: 0,
        response_format: responseFormat,
        messages: [
          { role: 'system', content: 'Responde únicamente con JSON válido.' },
          { role: 'user', content: '{"ok":true}' },
        ],
      }),
    })
  } catch (error) {
    const message = error instanceof Error && error.name === 'AbortError'
      ? `Timeout de ${config.AI_REQUEST_TIMEOUT} ms.`
      : error instanceof Error ? redact(error.message) : 'Error de red desconocido.'
    report('ERROR', message)
    process.exitCode = 1
    return
  } finally {
    clearTimeout(timeout)
  }

  const responseText = await response.text()
  if (!response.ok) {
    report('ERROR', providerMessage(responseText, response.status), response.status)
    process.exitCode = 1
    return
  }

  let payload: unknown
  try {
    payload = JSON.parse(responseText) as unknown
  } catch {
    report('ERROR', 'El proveedor respondió con un cuerpo no JSON.', response.status)
    process.exitCode = 1
    return
  }

  const content = payload && typeof payload === 'object' &&
    'choices' in payload && Array.isArray(payload.choices)
    ? payload.choices[0]?.message?.content
    : undefined
  if (typeof content !== 'string') {
    report('ERROR', 'La respuesta no contiene choices[0].message.content.', response.status)
    process.exitCode = 1
    return
  }

  let decoded: unknown
  try {
    decoded = JSON.parse(content) as unknown
  } catch {
    report('ERROR', 'El contenido generado no es JSON válido.', response.status)
    process.exitCode = 1
    return
  }

  if (!responseSchema.safeParse(decoded).success) {
    report('ERROR', 'La respuesta JSON no coincide con el esquema mínimo.', response.status)
    process.exitCode = 1
    return
  }

  report('OK', undefined, response.status)
}

main().catch((error: unknown) => {
  report('ERROR', error instanceof Error ? redact(error.message) : 'Error desconocido.')
  process.exitCode = 1
})
