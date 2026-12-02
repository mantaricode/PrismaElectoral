import { describe, expect, it } from 'vitest'

describe('configuración del backend', () => {
  it('no expone variables de administración en la configuración', async () => {
    const { config } = await import('./config.js')

    expect(config).not.toHaveProperty('ADMIN_API_TOKEN')
    expect(config).not.toHaveProperty('ADMIN_SESSION_TTL_SECONDS')
  })
})
