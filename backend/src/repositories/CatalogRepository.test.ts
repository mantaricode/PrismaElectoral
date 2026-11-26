import { beforeEach, describe, expect, it, vi } from 'vitest'

const database = vi.hoisted(() => ({ execute: vi.fn() }))

vi.mock('../db/pool.js', () => ({ pool: database }))
vi.mock('../db/transaction.js', () => ({ getScopedConnection: () => null }))

import { CatalogRepository } from './CatalogRepository.js'
import { partyCatalogQuerySchema, sourceCatalogQuerySchema } from '../validation/databaseSchemas.js'

describe('CatalogRepository', () => {
  const repository = new CatalogRepository()

  beforeEach(() => database.execute.mockReset())

  it('parametriza búsqueda y filtros de partidos, y usa columnas permitidas al ordenar', async () => {
    database.execute
      .mockResolvedValueOnce([[{ total: 2 }], []])
      .mockResolvedValueOnce([[
        {
          id: 3, nombre: 'Partido', siglas: 'P', descripcion: null,
          sitio_web: null, logo_url: null, estado_registro: 'INSCRITO', activo: 0,
        },
      ], []])
    const filters = partyCatalogQuerySchema.parse({
      search: "X%' OR 1=1 --",
      estado_registro: 'INSCRITO',
      activo: 'false',
      page: 3,
      limit: 5,
      sortBy: 'siglas',
      sortOrder: 'desc',
    })

    const result = await repository.listParties(filters, 10)

    expect(result.total).toBe(2)
    expect(result.data[0]).toMatchObject({ id: 3, name: 'Partido', active: false })
    expect(database.execute).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('nombre LIKE ? OR siglas LIKE ?'),
      ["%X%' OR 1=1 --%", "%X%' OR 1=1 --%", 'INSCRITO', 0],
    )
    expect(database.execute).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('ORDER BY `siglas` DESC'),
      ["%X%' OR 1=1 --%", "%X%' OR 1=1 --%", 'INSCRITO', 0, 5, 10],
    )
  })

  it('devuelve DTO público de fuentes sin nombres de archivo, rutas ni hashes', async () => {
    database.execute
      .mockResolvedValueOnce([[{ total: 1 }], []])
      .mockResolvedValueOnce([[
        {
          id: 9, titulo: 'Documento', entidad_emisora: 'Entidad',
          fecha_publicacion: '2026-03-04',
          url_original: 'https://example.test/documento', tipo_documento: 'INFORME',
          naturaleza: 'OFICIAL', estado_verificacion: 'VERIFICADA',
        },
      ], []])
    const filters = sourceCatalogQuerySchema.parse({ sortBy: 'titulo', limit: 10 })

    const result = await repository.listSources(filters, 0)
    const selectSql = database.execute.mock.calls[1]?.[0] as string

    expect(result.data[0]).toEqual({
      id: 9,
      title: 'Documento',
      issuingOrganization: 'Entidad',
      publishedAt: '2026-03-04',
      url: 'https://example.test/documento',
      sourceType: 'INFORME',
      nature: 'OFICIAL',
      verificationStatus: 'VERIFICADA',
    })
    expect(selectSql).not.toMatch(/ruta_archivo|nombre_archivo|tipo_mime|hash_sha256/)
    expect(database.execute).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('ORDER BY `titulo` ASC'),
      [10, 0],
    )
  })
})
