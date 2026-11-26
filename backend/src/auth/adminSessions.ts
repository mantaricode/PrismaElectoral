import { randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import { config } from '../config.js'

export type AdminSession = {
  id: string
  csrfToken: string
  expiresAt: number
}

const sessions = new Map<string, AdminSession>()

export function adminSessionCookieName() {
  return config.NODE_ENV === 'production'
    ? '__Host-prisma_admin_session'
    : 'prisma_admin_session'
}

export function adminSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'strict' as const,
    path: '/',
  }
}

export function setAdminSessionCookie(response: Response, sessionId: string) {
  response.cookie(adminSessionCookieName(), sessionId, {
    ...adminSessionCookieOptions(),
    maxAge: config.ADMIN_SESSION_TTL_SECONDS * 1000,
  })
}

export function clearAdminSessionCookie(response: Response) {
  response.clearCookie(adminSessionCookieName(), adminSessionCookieOptions())
}

function removeExpiredSessions(now: number) {
  for (const [id, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(id)
  }
}

export function createAdminSession(now = Date.now()): AdminSession {
  removeExpiredSessions(now)
  const session: AdminSession = {
    id: randomBytes(32).toString('base64url'),
    csrfToken: randomBytes(32).toString('base64url'),
    expiresAt: now + config.ADMIN_SESSION_TTL_SECONDS * 1000,
  }
  sessions.set(session.id, session)
  return session
}

export function findAdminSession(sessionId: string | undefined, now = Date.now()) {
  if (!sessionId) return undefined
  const session = sessions.get(sessionId)
  if (!session) return undefined
  if (session.expiresAt <= now) {
    sessions.delete(sessionId)
    return undefined
  }
  return session
}

export function destroyAdminSession(sessionId: string | undefined) {
  if (sessionId) sessions.delete(sessionId)
}

export function getAdminSessionId(request: Request) {
  const cookieHeader = request.get('cookie')
  if (!cookieHeader) return undefined
  const prefix = `${adminSessionCookieName()}=`
  const value = cookieHeader.split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
  return value?.slice(prefix.length)
}
