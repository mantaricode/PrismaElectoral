import { appendFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { ZodType } from 'zod'
import { config } from '../config.js'

export const MAX_JSON_ATTEMPTS = 3

export type JsonCallOptions<T> = {
  schema: ZodType<T>
  systemPrompt: string
  userPrompt: string
  rawLogPath: string
  auditContext: Record<string, string | number>
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function validationFeedback(issues: string[]) {
  return `La respuesta anterior no cumplió el esquema. Corrígela sin agregar datos no sustentados. Errores: ${issues.join('; ')}`
}

export async function requestValidatedJson<T>(options: JsonCallOptions<T>): Promise<T> {
  if (!config.AI_API_KEY) throw new Error('AI_API_KEY no está configurada en el servidor.')
  await mkdir(dirname(options.rawLogPath), { recursive: true })

  let feedback: string | undefined
  let lastIssues: string[] = []

  for (let attempt = 1; attempt <= MAX_JSON_ATTEMPTS; attempt += 1) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), config.AI_REQUEST_TIMEOUT)
    let response: Response | undefined
    let responseText = ''
    try {
      response = await fetch(`${config.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.AI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: config.AI_MODEL,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: options.systemPrompt },
            { role: 'user', content: [options.userPrompt, feedback].filter(Boolean).join('\n\n') },
          ],
        }),
      })
      responseText = await response.text()
      await appendFile(options.rawLogPath, `${JSON.stringify({
        timestamp: new Date().toISOString(),
        ...options.auditContext,
        attempt,
        status: response.status,
        rawResponse: responseText,
      })}\n`, 'utf8')

      if (!response.ok) {
        if (response.status >= 500 || response.status === 429) {
          lastIssues = [`El proveedor respondió HTTP ${response.status}.`]
        } else {
          throw new Error(`El proveedor de IA respondió HTTP ${response.status}.`)
        }
      } else {
        let payload: unknown
        try {
          payload = JSON.parse(responseText) as unknown
        } catch {
          lastIssues = ['La respuesta del proveedor no es JSON válido.']
        }

        if (payload && typeof payload === 'object' && 'choices' in payload && Array.isArray(payload.choices)) {
          const choice = payload.choices[0]
          const message = choice && typeof choice === 'object' && 'message' in choice ? choice.message : null
          const content = message && typeof message === 'object' && 'content' in message ? message.content : null
          if (typeof content !== 'string') {
            lastIssues = ['La respuesta no contiene texto JSON en choices[0].message.content.']
          } else {
            let decoded: unknown
            try {
              decoded = JSON.parse(content) as unknown
            } catch {
              lastIssues = ['El contenido generado no es JSON válido.']
            }
            if (decoded !== undefined) {
              const parsed = options.schema.safeParse(decoded)
              if (parsed.success) return parsed.data
              lastIssues = parsed.error.issues.map((issue) =>
                `${issue.path.join('.') || 'raíz'}: ${issue.message}`,
              )
            }
          }
        } else if (lastIssues.length === 0) {
          lastIssues = ['El proveedor devolvió una estructura de Chat Completions inválida.']
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError' && !error.message.startsWith('El proveedor')) {
        lastIssues = ['Fallo de red al contactar al proveedor.']
      } else if (error instanceof Error && error.name === 'AbortError') {
        lastIssues = [`La llamada superó el timeout de ${config.AI_REQUEST_TIMEOUT} ms.`]
      } else {
        throw error
      }
      await appendFile(options.rawLogPath, `${JSON.stringify({
        timestamp: new Date().toISOString(),
        ...options.auditContext,
        attempt,
        transportError: lastIssues[0],
      })}\n`, 'utf8')
    } finally {
      clearTimeout(timeout)
    }

    if (attempt < MAX_JSON_ATTEMPTS) {
      feedback = validationFeedback(lastIssues)
      await wait(attempt * 1000)
    }
  }

  throw new Error(`Respuesta rechazada tras ${MAX_JSON_ATTEMPTS} intentos: ${lastIssues.join('; ')}`)
}
