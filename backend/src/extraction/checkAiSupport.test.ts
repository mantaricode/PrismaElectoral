import { describe, expect, it } from 'vitest'
import {
  classifyHttpFailure,
  describeFailure,
  extractModelNames,
  extractProviderErrorMessage,
  parseCheckAiArgs,
  redactSecrets,
  responseFormatResult,
  truncateErrorBody,
} from './checkAiSupport.js'

describe('diagnóstico de check:ai', () => {
  it.each([
    [401, 'authentication'],
    [403, 'authentication'],
    [404, 'model-not-found'],
    [429, 'quota'],
    [503, 'service-saturated'],
    [400, 'http-error'],
  ] as const)('clasifica HTTP %i', (status, expected) => {
    expect(classifyHttpFailure(status)).toBe(expected)
  })

  it('identifica timeout y entrega etiquetas legibles', () => {
    expect(describeFailure('timeout')).toBe('timeout')
    expect(describeFailure('model-not-found')).toBe('modelo no encontrado')
  })

  it('redacta credenciales y recorta cuerpos largos', () => {
    expect(redactSecrets('Bearer secret-token', 'secret-token')).toBe('Bearer [REDACTED]')
    expect(redactSecrets('?key=secret-key')).toBe('?key=[REDACTED]')
    expect(truncateErrorBody('x'.repeat(8), 5)).toBe('xxxxx…[truncated]')
  })

  it('solo confirma response_format tras respuesta JSON válida o su rechazo explícito', () => {
    expect(responseFormatResult(200, true, '')).toBe('supported')
    expect(responseFormatResult(400, false, 'response_format is unsupported')).toBe('rejected')
    expect(responseFormatResult(503, false, 'service unavailable')).toBe('unconfirmed')
  })

  it('extrae y normaliza solo los nombres del endpoint de modelos', () => {
    expect(extractModelNames({
      data: [{ id: 'models/gemini-3.8-flash', extra: 'ignored' }, { id: 'gemini-3.6-flash' }],
    })).toEqual(['gemini-3.8-flash', 'gemini-3.6-flash'])
    expect(extractModelNames({ invalid: [] })).toEqual([])
  })

  it('extrae el mensaje de error del formato envuelto que devuelve Gemini', () => {
    expect(extractProviderErrorMessage([{
      error: { code: 503, message: 'High demand', status: 'UNAVAILABLE' },
    }])).toBe('High demand')
  })

  it('permite elegir modelo y limita los intentos a dos', () => {
    expect(parseCheckAiArgs(
      ['--json', '--model', 'gemini-3.8-flash', '--attempts', '3'],
      'gemini-3.6-flash',
    )).toEqual({
      listModels: false,
      mode: 'json',
      model: 'gemini-3.8-flash',
      attempts: 3,
    })
    expect(parseCheckAiArgs([], 'gemini-3.6-flash').model).toBe('gemini-3.6-flash')
    expect(() => parseCheckAiArgs(['--attempts', '4'], 'model')).toThrow('--attempts solo acepta 1, 2 o 3.')
    expect(() => parseCheckAiArgs(['--list-models', '--model', 'x'], 'model'))
      .toThrow('--list-models no se combina con modos ni otras opciones.')
    expect(() => parseCheckAiArgs(['--plain', '--json'], 'model'))
      .toThrow('Selecciona solo un modo de diagnóstico.')
  })
})
