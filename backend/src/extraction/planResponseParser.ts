import { JsonResponseTruncatedError } from './truncationError.js'

function extractBalancedJson(value: string, start: number) {
  const opening = value[start]
  if (opening !== '{' && opening !== '[') return null
  const closingStack: string[] = []
  let inString = false
  let escaped = false

  for (let index = start; index < value.length; index += 1) {
    const character = value[index]!
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === '"') {
        inString = false
      }
      continue
    }

    if (character === '"') {
      inString = true
    } else if (character === '{') {
      closingStack.push('}')
    } else if (character === '[') {
      closingStack.push(']')
    } else if (character === '}' || character === ']') {
      if (closingStack.pop() !== character) return null
      if (closingStack.length === 0) return value.slice(start, index + 1)
    }
  }
  return null
}

export function parseJsonContent(content: string): unknown {
  const cleaned = content
    .replace(/```(?:json)?/giu, '')
    .trim()
  try {
    return JSON.parse(cleaned) as unknown
  } catch {
    const start = cleaned.search(/[{\[]/u)
    if (start < 0) throw new Error('El contenido no contiene un objeto o arreglo JSON.')
    const candidate = extractBalancedJson(cleaned, start)
    if (candidate === null) {
      throw new JsonResponseTruncatedError(
        'El contenido JSON está truncado: terminó antes de cerrar el objeto o arreglo.',
      )
    }
    try {
      return JSON.parse(candidate) as unknown
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'error sintáctico'
      throw new Error(`El contenido contiene JSON inválido: ${detail}`)
    }
  }
}

export function parsePlanProposalsResponse(content: string): unknown {
  const decoded = parseJsonContent(content)
  if (Array.isArray(decoded)) return { propuestas: decoded }
  if (!decoded || typeof decoded !== 'object') return decoded

  const record = decoded as Record<string, unknown>
  for (const key of ['propuestas', 'proposals', 'items']) {
    if (Array.isArray(record[key])) return { propuestas: record[key] }
  }
  return decoded
}
