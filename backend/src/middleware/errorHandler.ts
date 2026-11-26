import type { ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'
import { AppError } from '../errors.js'

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof AppError) {
    response.status(error.statusCode).json({ error: { code: error.code, message: error.message } })
    return
  }
  if (error instanceof ZodError) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Los datos enviados no son válidos.' } })
    return
  }
  if (error instanceof SyntaxError && 'status' in error && error.status === 400) {
    response.status(400).json({ error: { code: 'INVALID_JSON', message: 'El cuerpo de la solicitud no contiene JSON válido.' } })
    return
  }
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') {
    if (error.code === 'ER_DUP_ENTRY') {
      response.status(409).json({ error: { code: 'DUPLICATE_RESOURCE', message: 'El registro entra en conflicto con un valor único existente.' } })
      return
    }
    if (['ER_NO_REFERENCED_ROW_2', 'ER_ROW_IS_REFERENCED_2', 'ER_CHECK_CONSTRAINT_VIOLATED', 'ER_CONSTRAINT_FAILED'].includes(error.code)) {
      response.status(409).json({ error: { code: 'DATABASE_CONSTRAINT', message: 'La operación no cumple una relación o restricción de la base de datos.' } })
      return
    }
    if (['ECONNREFUSED', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST', 'ECONNRESET'].includes(error.code)) {
      console.error('Database connection error:', error.code)
      response.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'La base de datos no está disponible temporalmente.' } })
      return
    }
  }
  console.error('Unhandled API error:', error)
  response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Ocurrió un error interno. Inténtalo más tarde.' } })
}
