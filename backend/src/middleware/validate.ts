import type { Request, Response, NextFunction } from 'express'
import type { ZodType } from 'zod'
import { AppError } from '../errors.js'

export function validateParams(schema: ZodType) {
  return (request: Request, _response: Response, next: NextFunction) => {
    const parsed = schema.safeParse(request.params)
    if (!parsed.success) return next(new AppError(400, 'INVALID_PARAMETERS', 'Los parámetros de la solicitud no son válidos.'))
    request.params = parsed.data as Request['params']
    next()
  }
}
