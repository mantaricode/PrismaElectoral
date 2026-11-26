import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const state = vi.hoisted(() => ({
  config: {
    ADMIN_API_TOKEN: 'test-admin-token-with-more-than-thirty-two-characters',
    ADMIN_SESSION_TTL_SECONDS: 60,
    FRONTEND_URL: 'http://localhost:5173',
    NODE_ENV: 'test',
    TRUST_PROXY_HOPS: 0,
  },
  service: {
    list: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    createAggregate: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}))

vi.mock('../config.js', () => ({ config: state.config, databaseConfigured: false }))
vi.mock('../db/pool.js', () => ({ pool: null }))
vi.mock('../services/CrudService.js', () => ({
  CrudService: vi.fn(function CrudServiceMock() { return state.service }),
}))
vi.mock('../repositories/CandidateRepository.js', () => ({
  CandidateRepository: vi.fn(function CandidateRepositoryMock() {
    return { getTopics: vi.fn().mockResolvedValue([]) }
  }),
}))

import { app } from '../app.js'
import {
  adminSessionCookieName,
  adminSessionCookieOptions,
  createAdminSession,
} from '../auth/adminSessions.js'

const origin = state.config.FRONTEND_URL

function cookieFrom(response: request.Response) {
  const cookies = response.headers['set-cookie'] as string[] | undefined
  const cookie = cookies?.find((value) => value.startsWith(`${adminSessionCookieName()}=`))
  return cookie?.split(';')[0]
}

function firstSetCookie(response: request.Response) {
  return response.headers['set-cookie']?.[0] ?? ''
}

describe('autenticación administrativa por sesión', () => {
  beforeEach(() => {
    for (const mock of Object.values(state.service)) mock.mockReset()
    state.service.list.mockResolvedValue({ data: [], total: 0, limit: 100, offset: 0 })
    state.service.create.mockResolvedValue({ id: 1 })
  })

  it('autentica sin devolver la credencial y crea una cookie de sesión segura', async () => {
    const response = await request(app)
      .post('/api/admin/auth/login')
      .set('Origin', origin)
      .send({ credential: state.config.ADMIN_API_TOKEN })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ authenticated: true })
    expect(response.body.csrfToken).toEqual(expect.any(String))
    expect(JSON.stringify(response.body)).not.toContain(state.config.ADMIN_API_TOKEN)
    expect(cookieFrom(response)).toMatch(/^prisma_admin_session=[A-Za-z0-9_-]+$/)
    expect(firstSetCookie(response)).toMatch(/HttpOnly/i)
    expect(firstSetCookie(response)).toMatch(/SameSite=Strict/i)
  })

  it('rechaza credenciales incorrectas o ausentes sin emitir sesión', async () => {
    const disallowedOrigin = await request(app)
      .post('/api/admin/auth/login')
      .set('Origin', 'https://attacker.example')
      .send({ credential: state.config.ADMIN_API_TOKEN })
    const invalid = await request(app)
      .post('/api/admin/auth/login')
      .set('Origin', origin)
      .send({ credential: 'incorrecta' })
    const missing = await request(app)
      .post('/api/admin/auth/login')
      .set('Origin', origin)
      .send({})

    expect(disallowedOrigin.status).toBe(403)
    expect(disallowedOrigin.headers['set-cookie']).toBeUndefined()
    expect(invalid.status).toBe(401)
    expect(invalid.body.error.message).not.toContain('incorrecta')
    expect(invalid.headers['set-cookie']).toBeUndefined()
    expect(missing.status).toBe(400)
    expect(missing.headers['set-cookie']).toBeUndefined()
  })

  it('acepta sesión con CSRF, mantiene GET público y rechaza escrituras sin autorización', async () => {
    const login = await request(app)
      .post('/api/admin/auth/login')
      .set('Origin', origin)
      .send({ credential: state.config.ADMIN_API_TOKEN })
    const cookie = cookieFrom(login)!
    const csrfToken = login.body.csrfToken as string

    const publicRead = await request(app).get('/api/elections')
    const noAdminSession = await request(app).get('/api/admin/auth/me')
    const noSession = await request(app).post('/api/elections').send({ nombre: 'Elección' })
    const noCsrf = await request(app)
      .post('/api/elections')
      .set('Cookie', cookie)
      .set('Origin', origin)
      .send({ nombre: 'Elección' })
    const wrongOrigin = await request(app)
      .post('/api/elections')
      .set('Cookie', cookie)
      .set('Origin', 'https://attacker.example')
      .set('X-CSRF-Token', csrfToken)
      .send({ nombre: 'Elección' })
    const validSession = await request(app)
      .post('/api/elections')
      .set('Cookie', cookie)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfToken)
      .send({ nombre: 'Elección' })
    const legacyBearer = await request(app)
      .post('/api/elections')
      .set('Authorization', `Bearer ${state.config.ADMIN_API_TOKEN}`)
      .send({ nombre: 'Elección' })

    expect(publicRead.status).toBe(200)
    expect(noAdminSession.status).toBe(401)
    expect(noSession.status).toBe(401)
    expect(noCsrf.status).toBe(403)
    expect(wrongOrigin.status).toBe(403)
    expect(validSession.status).toBe(201)
    expect(legacyBearer.status).toBe(201)
    expect(state.service.create).toHaveBeenCalledTimes(2)
  })

  it('consulta y revoca la sesión al cerrar sesión', async () => {
    const login = await request(app)
      .post('/api/admin/auth/login')
      .set('Origin', origin)
      .send({ credential: state.config.ADMIN_API_TOKEN })
    const cookie = cookieFrom(login)!
    const csrfToken = login.body.csrfToken as string

    const me = await request(app).get('/api/admin/auth/me').set('Cookie', cookie)
    expect(me.status).toBe(200)
    expect(me.body).toMatchObject({ authenticated: true, csrfToken })

    const logout = await request(app)
      .post('/api/admin/auth/logout')
      .set('Cookie', cookie)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfToken)
    const afterLogout = await request(app).get('/api/admin/auth/me').set('Cookie', cookie)

    expect(logout.status).toBe(204)
    expect(firstSetCookie(logout)).toMatch(/prisma_admin_session=;/)
    expect(afterLogout.status).toBe(401)
  })

  it('rechaza sesiones expiradas', async () => {
    const expired = createAdminSession(Date.now() - state.config.ADMIN_SESSION_TTL_SECONDS * 1000 - 1)
    const response = await request(app)
      .get('/api/admin/auth/me')
      .set('Cookie', `${adminSessionCookieName()}=${expired.id}`)

    expect(response.status).toBe(401)
  })

  it('habilita CORS con credenciales solo para el frontend configurado', async () => {
    const allowed = await request(app)
      .options('/api/elections')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-csrf-token')
    const rejected = await request(app)
      .options('/api/elections')
      .set('Origin', 'https://attacker.example')
      .set('Access-Control-Request-Method', 'POST')

    expect(allowed.status).toBe(204)
    expect(allowed.headers['access-control-allow-origin']).toBe(origin)
    expect(allowed.headers['access-control-allow-credentials']).toBe('true')
    expect(rejected.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('requiere HTTPS y marca Secure en cookies de producción', async () => {
    const originalMode = state.config.NODE_ENV
    try {
      state.config.NODE_ENV = 'production'
      expect(adminSessionCookieName()).toBe('__Host-prisma_admin_session')
      expect(adminSessionCookieOptions()).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/',
      })
      const response = await request(app).get('/api/admin/auth/me')
      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('HTTPS_REQUIRED')
    } finally {
      state.config.NODE_ENV = originalMode
    }
  })

  it('requiere HTTPS en desarrollo cuando el frontend no es local', async () => {
    const originalMode = state.config.NODE_ENV
    const originalFrontendUrl = state.config.FRONTEND_URL
    try {
      state.config.NODE_ENV = 'development'
      state.config.FRONTEND_URL = 'http://admin.example'
      const response = await request(app).get('/api/admin/auth/me')
      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('HTTPS_REQUIRED')
    } finally {
      state.config.NODE_ENV = originalMode
      state.config.FRONTEND_URL = originalFrontendUrl
    }
  })

  it('limita los intentos fallidos de inicio de sesión', async () => {
    const responses = []
    for (let attempt = 0; attempt < 6; attempt += 1) {
      responses.push(await request(app)
        .post('/api/admin/auth/login')
        .set('Origin', origin)
        .send({ credential: 'incorrecta' }))
    }
    expect(responses.some((response) => response.status === 429)).toBe(true)
  })
})
