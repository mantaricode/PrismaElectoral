export type AiFailureKind =
  | 'authentication'
  | 'model-not-found'
  | 'quota'
  | 'service-saturated'
  | 'http-error'
  | 'timeout'
  | 'network-error'

export function classifyHttpFailure(status: number): AiFailureKind {
  if (status === 401 || status === 403) return 'authentication'
  if (status === 404) return 'model-not-found'
  if (status === 429) return 'quota'
  if (status === 503) return 'service-saturated'
  return 'http-error'
}

export function redactSecrets(value: string, apiKey?: string) {
  let safeValue = value
  if (apiKey) safeValue = safeValue.split(apiKey).join('[REDACTED]')
  return safeValue
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:key|api_key|token|access_token)=)[^&\s]+/gi, '$1[REDACTED]')
}

export function truncateErrorBody(value: string, limit = 500) {
  const trimmed = value.trim()
  return trimmed.length > limit ? `${trimmed.slice(0, limit)}…[truncated]` : trimmed
}

export function extractModelNames(payload: unknown) {
  const entries = payload && typeof payload === 'object' && 'data' in payload &&
    Array.isArray(payload.data)
    ? payload.data
    : payload && typeof payload === 'object' && 'models' in payload &&
      Array.isArray(payload.models) ? payload.models : null
  if (!entries) return []

  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const value = 'id' in entry && typeof entry.id === 'string'
      ? entry.id
      : 'name' in entry && typeof entry.name === 'string' ? entry.name : null
    return value ? [value.replace(/^models\//, '')] : []
  })
}

export function extractProviderErrorMessage(payload: unknown): string | null {
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const message = extractProviderErrorMessage(item)
      if (message) return message
    }
    return null
  }
  if (!payload || typeof payload !== 'object') return null

  if ('error' in payload) {
    const error = payload.error
    if (typeof error === 'string') return error
    if (error && typeof error === 'object' && 'message' in error &&
        typeof error.message === 'string') return error.message
  }
  if ('message' in payload && typeof payload.message === 'string') {
    return payload.message
  }
  return null
}

export type CheckAiOptions = {
  listModels: boolean
  mode: 'plain' | 'json' | 'reasoning-low' | 'native-plain'
  model: string
  attempts: number
}

export function parseCheckAiArgs(args: string[], defaultModel: string): CheckAiOptions {
  const values = new Map<string, string>()
  let listModels = false
  let mode: CheckAiOptions['mode'] = 'plain'
  for (let index = 0; index < args.length;) {
    const key = args[index]
    if (key === '--list-models') {
      if (listModels) throw new Error('No repitas --list-models.')
      listModels = true
      index += 1
      continue
    }
    if (key === '--plain' || key === '--json' ||
        key === '--reasoning-low' || key === '--native-plain') {
      if (mode !== 'plain' || values.has('mode')) {
        throw new Error('Selecciona solo un modo de diagnóstico.')
      }
      mode = key === '--plain' ? 'plain'
        : key === '--json' ? 'json'
          : key === '--reasoning-low' ? 'reasoning-low' : 'native-plain'
      values.set('mode', mode)
      index += 1
      continue
    }
    if (key !== '--model' && key !== '--attempts') {
      throw new Error(`Opción desconocida: ${key ?? ''}`)
    }
    const value = args[index + 1]
    if (!value || value.startsWith('--') || values.has(key)) {
      throw new Error(`La opción ${key} requiere un valor y no puede repetirse.`)
    }
    values.set(key, value)
    index += 2
  }

  if (listModels && values.size > 0) {
    throw new Error('--list-models no se combina con modos ni otras opciones.')
  }
  const model = values.get('--model') ?? defaultModel
  if (!model.trim()) throw new Error('--model no puede estar vacío.')
  const attempts = Number(values.get('--attempts') ?? 1)
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 3) {
    throw new Error('--attempts solo acepta 1, 2 o 3.')
  }
  return { listModels, mode, model, attempts }
}

export function responseFormatResult(
  status: number,
  validJsonResponse: boolean,
  providerError: string,
): 'supported' | 'rejected' | 'unconfirmed' {
  if (status >= 200 && status < 300 && validJsonResponse) return 'supported'
  if (
    status === 400 &&
    /response[_ ]?format|json[_ ]?object|structured output/i.test(providerError) &&
    /unsupported|not support|invalid|unknown|unrecognized/i.test(providerError)
  ) {
    return 'rejected'
  }
  return 'unconfirmed'
}

export function describeFailure(kind: AiFailureKind) {
  switch (kind) {
    case 'authentication': return 'error de autenticación/autorización'
    case 'model-not-found': return 'modelo no encontrado'
    case 'quota': return 'cuota o límite de solicitudes'
    case 'service-saturated': return 'servicio saturado'
    case 'http-error': return 'error HTTP del proveedor'
    case 'timeout': return 'timeout'
    case 'network-error': return 'error de red'
  }
}
