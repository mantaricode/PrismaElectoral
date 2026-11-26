import type { Request, Response, NextFunction } from 'express'
import { AppError } from '../errors.js'
import { config } from '../config.js'
import {
  clearAdminSessionCookie,
  findAdminSession,
  getAdminSessionId,
  type AdminSession,
} from '../auth/adminSessions.js'
import { constantTimeEqual } from '../auth/secureCompare.js'

export function requireSecureTransport(request: Request, _response: Response, next: NextFunction) {
  const frontendUrl = new URL(config.FRONTEND_URL)
  const isLocalDevelopment = config.NODE_ENV !== 'production' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(frontendUrl.hostname)
  if (!isLocalDevelopment && !request.secure) {
    next(new AppError(403, 'HTTPS_REQUIRED', 'El acceso administrativo requiere HTTPS.'))
    return
  }
  next()
}

export function requireTrustedOrigin(request: Request, _response: Response, next: NextFunction) {
  const origin = request.get('origin')
  const allowedOrigin = new URL(config.FRONTEND_URL).origin
  if (origin !== allowedOrigin) {
    next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'El origen de la solicitud no está autorizado.'))
    return
  }
  next()
}

export function requireAdminSession(request: Request, response: Response, next: NextFunction) {
  const sessionId = getAdminSessionId(request)
  const session = findAdminSession(sessionId)
  if (!session) {
    if (sessionId) clearAdminSessionCookie(response)
    next(new AppError(401, 'UNAUTHORIZED', 'Se requiere una sesión administrativa válida.'))
    return
  }
  response.locals.adminSession = session
  next()
}

export function requireAdminCsrf(request: Request, response: Response, next: NextFunction) {
  const session = response.locals.adminSession as AdminSession | undefined
  const supplied = request.get('x-csrf-token')
  if (!session || request.get('origin') !== new URL(config.FRONTEND_URL).origin ||
    !supplied || !constantTimeEqual(supplied, session.csrfToken)) {
    next(new AppError(403, 'CSRF_VALIDATION_FAILED', 'La solicitud no superó la validación de seguridad.'))
    return
  }
  next()
}
