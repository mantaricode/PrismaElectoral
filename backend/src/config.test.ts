import { afterEach, describe, expect, it, vi } from 'vitest'

describe('configuración del token administrativo', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('permite dejar ADMIN_API_TOKEN vacío para mantener deshabilitadas las escrituras', async () => {
    vi.stubEnv('ADMIN_API_TOKEN', '')
    vi.resetModules()

    const { config } = await import('./config.js')
    expect(config.ADMIN_API_TOKEN).toBeUndefined()
  })
})
