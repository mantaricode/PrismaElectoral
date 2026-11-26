import { timingSafeEqual } from 'node:crypto'
import type { Request, Response, NextFunction } from 'express'
import { config } from '../config.js'
import { AppError } from '../errors.js'

export function requireAdminToken(request: Request, _response: Response, next: NextFunction) {
  const expected = config.ADMIN_API_TOKEN
  if (!expected) {
    next(new AppError(503, 'WRITE_API_NOT_CONFIGURED', 'Las operaciones de escritura no están configuradas.'))
    return
  }

  const authorization = request.get('authorization')
  const match = authorization?.match(/^Bearer ([^\s]+)$/)
  if (!match) {
    next(new AppError(401, 'UNAUTHORIZED', 'Se requiere un token de administrador válido.'))
    return
  }

  const supplied = Buffer.from(match[1]!, 'utf8')
  const configured = Buffer.from(expected, 'utf8')
  if (supplied.length !== configured.length || !timingSafeEqual(supplied, configured)) {
    next(new AppError(401, 'UNAUTHORIZED', 'Se requiere un token de administrador válido.'))
    return
  }

  next()
}
