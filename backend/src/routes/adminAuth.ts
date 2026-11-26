import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { getAdminSession, loginAdmin, logoutAdmin } from '../controllers/AdminAuthController.js'
import {
  requireAdminCsrf,
  requireAdminSession,
  requireSecureTransport,
  requireTrustedOrigin,
} from '../middleware/adminSecurity.js'

const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (_request, response) => {
    response.status(429).json({
      error: { code: 'LOGIN_RATE_LIMITED', message: 'Demasiados intentos. Espera antes de volver a intentarlo.' },
    })
  },
})

export const adminAuthRouter = Router()

adminAuthRouter.post('/login', requireSecureTransport, loginRateLimit, requireTrustedOrigin, loginAdmin)
adminAuthRouter.post(
  '/logout',
  requireSecureTransport,
  requireTrustedOrigin,
  requireAdminSession,
  requireAdminCsrf,
  logoutAdmin,
)
adminAuthRouter.get('/me', requireSecureTransport, requireAdminSession, getAdminSession)
