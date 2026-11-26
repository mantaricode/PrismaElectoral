import type { Request, Response, NextFunction } from 'express'
import { config } from '../config.js'
import { AppError } from '../errors.js'
import { clearAdminSessionCookie, findAdminSession, getAdminSessionId } from '../auth/adminSessions.js'
import { constantTimeEqual } from '../auth/secureCompare.js'

export function requireAdminToken(request: Request, response: Response, next: NextFunction) {
  if (config.NODE_ENV === 'production' && !request.secure) {
    next(new AppError(403, 'HTTPS_REQUIRED', 'El acceso administrativo requiere HTTPS.'))
    return
  }

  const expected = config.ADMIN_API_TOKEN
  if (!expected) {
    next(new AppError(503, 'WRITE_API_NOT_CONFIGURED', 'Las operaciones de escritura no están configuradas.'))
    return
  }

  const authorization = request.get('authorization')
  if (authorization !== undefined) {
    const match = authorization.match(/^Bearer ([^\s]+)$/)
    if (match && constantTimeEqual(match[1]!, expected)) {
      next()
      return
    }
    next(new AppError(401, 'UNAUTHORIZED', 'Se requiere una sesión administrativa válida.'))
    return
  }

  const sessionId = getAdminSessionId(request)
  const session = findAdminSession(sessionId)
  if (!session) {
    if (sessionId) clearAdminSessionCookie(response)
    next(new AppError(401, 'UNAUTHORIZED', 'Se requiere una sesión administrativa válida.'))
    return
  }

  const origin = request.get('origin')
  const csrfToken = request.get('x-csrf-token')
  if (origin !== new URL(config.FRONTEND_URL).origin ||
    !csrfToken || !constantTimeEqual(csrfToken, session.csrfToken)) {
    next(new AppError(403, 'CSRF_VALIDATION_FAILED', 'La solicitud no superó la validación de seguridad.'))
    return
  }

  next()
}
