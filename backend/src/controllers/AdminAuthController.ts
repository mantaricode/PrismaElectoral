import type { Request, Response, NextFunction } from 'express'
import {
  clearAdminSessionCookie,
  createAdminSession,
  destroyAdminSession,
  setAdminSessionCookie,
  type AdminSession,
} from '../auth/adminSessions.js'
import { constantTimeEqual } from '../auth/secureCompare.js'
import { config } from '../config.js'
import { AppError } from '../errors.js'
import { adminLoginSchema } from '../validation/adminAuthSchemas.js'

export const loginAdmin = (request: Request, response: Response, next: NextFunction) => {
  try {
    const { credential } = adminLoginSchema.parse(request.body)
    const expected = config.ADMIN_API_TOKEN
    if (!expected) {
      throw new AppError(503, 'WRITE_API_NOT_CONFIGURED', 'Las operaciones de escritura no están configuradas.')
    }
    if (!constantTimeEqual(credential, expected)) {
      throw new AppError(401, 'UNAUTHORIZED', 'La credencial administrativa no es válida.')
    }

    const session = createAdminSession()
    setAdminSessionCookie(response, session.id)
    response.status(200).json({
      authenticated: true,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    })
  } catch (error) { next(error) }
}

export const getAdminSession = (_request: Request, response: Response) => {
  const session = response.locals.adminSession as AdminSession
  response.json({
    authenticated: true,
    csrfToken: session.csrfToken,
    expiresAt: session.expiresAt,
  })
}

export const logoutAdmin = (_request: Request, response: Response) => {
  const session = response.locals.adminSession as AdminSession
  destroyAdminSession(session.id)
  clearAdminSessionCookie(response)
  response.status(204).end()
}
