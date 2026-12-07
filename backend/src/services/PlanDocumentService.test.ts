import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../errors.js'
import { planPdfFilename, PlanDocumentService } from './PlanDocumentService.js'

describe('PlanDocumentService', () => {
  let temporaryDirectory = ''

  afterEach(async () => {
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true })
    temporaryDirectory = ''
  })

  it('resuelve únicamente el nombre relativo guardado para el PDF del plan', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'plan-document-'))
    const fileName = 'Plan de Gobierno - Si Creo.pdf'
    await writeFile(join(temporaryDirectory, fileName), '%PDF-test')
    const repository = { getStoredPdfPath: vi.fn().mockResolvedValue(`documents/planes/${fileName}`) }

    const result = await new PlanDocumentService(repository, temporaryDirectory).getPdfFile(8)

    expect(result).toMatchObject({
      fileName,
      filePath: join(temporaryDirectory, fileName),
      size: 9,
    })
    expect(repository.getStoredPdfPath).toHaveBeenCalledWith(8)
  })

  it.each([
    '../secret.pdf',
    '/etc/passwd',
    'C:\\secret.pdf',
    'documents/planes/../../secret.pdf',
    'documents/planes/%2e%2e.pdf',
    'documents/other/plan.pdf',
    'https://example.test/plan.pdf',
  ])('rechaza la ruta guardada no permitida %s', async (storedPath) => {
    const service = new PlanDocumentService({
      getStoredPdfPath: vi.fn().mockResolvedValue(storedPath),
    }, 'C:/not-used')

    await expect(service.getPdfFile(8)).rejects.toMatchObject({
      statusCode: 404,
      code: 'PLAN_DOCUMENT_NOT_FOUND',
    })
  })

  it('rechaza un PDF enlazado simbólicamente fuera de la carpeta permitida', async ({ skip }) => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'plan-document-symlink-'))
    const root = join(temporaryDirectory, 'planes')
    const outside = join(temporaryDirectory, 'outside.pdf')
    const linked = join(root, 'plan.pdf')
    await mkdir(root)
    await writeFile(outside, '%PDF-outside')
    try {
      await symlink(outside, linked, 'file')
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error &&
          ['EPERM', 'EACCES', 'ENOSYS'].includes(String(error.code))) {
        skip()
        return
      }
      throw error
    }

    const service = new PlanDocumentService({
      getStoredPdfPath: vi.fn().mockResolvedValue('documents/planes/plan.pdf'),
    }, root)

    await expect(service.getPdfFile(8)).rejects.toMatchObject({
      statusCode: 404,
      code: 'PLAN_DOCUMENT_NOT_FOUND',
    })
  })

  it('no sirve directorios ni PDFs que no existan', async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'plan-document-missing-'))
    const service = new PlanDocumentService({
      getStoredPdfPath: vi.fn().mockResolvedValue('documents/planes/missing.pdf'),
    }, temporaryDirectory)

    await expect(service.getPdfFile(8)).rejects.toBeInstanceOf(AppError)
  })

  it('valida nombres de archivo sin descodificar rutas suministradas por el cliente', () => {
    expect(planPdfFilename('documents/planes/plan.pdf')).toBe('plan.pdf')
    expect(() => planPdfFilename('documents/planes/%2e%2e.pdf')).toThrow()
  })
})
