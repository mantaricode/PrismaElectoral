import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const service = vi.hoisted(() => ({ getPdfFile: vi.fn() }))
vi.mock('../services/PlanDocumentService.js', () => ({
  PlanDocumentService: vi.fn(function PlanDocumentServiceMock() { return service }),
}))

import { app } from '../app.js'

describe('endpoint de documentos de planes', () => {
  let temporaryDirectory = ''

  beforeEach(async () => {
    service.getPdfFile.mockReset()
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'plan-document-api-'))
    const filePath = join(temporaryDirectory, 'plan.pdf')
    await writeFile(filePath, '%PDF-test')
    service.getPdfFile.mockResolvedValue({
      filePath,
      fileName: 'Plan de Gobierno - Si Creo.pdf',
      size: 9,
    })
  })

  afterEach(async () => {
    await rm(temporaryDirectory, { recursive: true, force: true })
  })

  it('sirve el PDF asociado al ID de plan con disposition inline', async () => {
    const response = await request(app).get('/api/documents/planes/8')

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('application/pdf')
    expect(response.headers['content-disposition']).toContain('inline')
    expect(response.headers['content-disposition']).toContain('Plan%20de%20Gobierno')
    expect(response.body.toString()).toContain('%PDF-test')
    expect(service.getPdfFile).toHaveBeenCalledWith(8)
  })

  it.each([
    '/api/documents/planes/0',
    '/api/documents/planes/%252e%252e',
    '/api/documents/planes/C%3A%5Csecret.pdf',
    '/api/documents/planes/8/other.pdf',
  ])('rechaza identificadores o rutas de documento manipuladas: %s', async (path) => {
    const response = await request(app).get(path)

    expect([400, 404]).toContain(response.status)
    expect(service.getPdfFile).not.toHaveBeenCalled()
  })
})
