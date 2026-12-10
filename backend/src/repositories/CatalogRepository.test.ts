import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  organizationQuerySchema,
  partyCatalogQuerySchema,
  partyPlanQuerySchema,
  sourceCatalogQuerySchema,
} from '../validation/databaseSchemas.js'

const database = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock('../db/pool.js', () => ({ pool: database }))
vi.mock('../db/transaction.js', () => ({ getScopedConnection: () => null }))

import { CatalogRepository } from './CatalogRepository.js'

describe('CatalogRepository', () => {
  const repository = new CatalogRepository()

  beforeEach(() => database.execute.mockReset())

  it('busca partidos en la tabla nueva con parámetros y orden neutral', async () => {
    database.execute
      .mockResolvedValueOnce([[{ total: 1 }], []])
      .mockResolvedValueOnce([[
        {
          partido_id: 3,
          nombre_oficial: 'Partido de prueba',
          siglas: 'PDP',
          lider_presidente: 'Líder de prueba',
          descripcion_corta: null,
          url_logo: null,
        },
      ], []])
    const filters = partyCatalogQuerySchema.parse({ search: "X%' OR 1=1 --", page: 2, limit: 5 })
    const result = await repository.listParties(filters, 5)
    const [sql, values] = database.execute.mock.calls[1] as [string, unknown[]]

    expect(result.data).toMatchObject([{ id: 3, name: 'Partido de prueba', acronym: 'PDP' }])
    expect(result.data[0]?.presidentLeader).toBe('Líder de prueba')
    expect(sql).toContain('lider_presidente')
    expect(sql).toContain('FROM partidos')
    expect(sql).toContain('ORDER BY nombre_oficial')
    expect(sql).not.toContain('partidos_politicos')
    expect(values).toEqual(["%X%' OR 1=1 --%", "%X%' OR 1=1 --%", 5, 5])
  })

  it('aplica la pestaña oficial/terciaria y solo expone fuentes del directorio', async () => {
    database.execute
      .mockResolvedValueOnce([[{ total: 1 }], []])
      .mockResolvedValueOnce([[
        {
          fuente_id: 9,
          nombre: 'Fuente de prueba',
          categoria: 'OFICIAL',
          subtipo: 'PORTAL',
          descripcion_uso: null,
          url_principal: 'https://example.test',
          url_icono: null,
        },
      ], []])
    const filters = sourceCatalogQuerySchema.parse({ category: 'OFICIAL', limit: 10 })
    const result = await repository.listSources(filters, 0)
    const [sql, values] = database.execute.mock.calls[1] as [string, unknown[]]

    expect(result.data[0]).toMatchObject({ id: 9, category: 'OFICIAL', url: 'https://example.test' })
    expect(sql).toContain('en_directorio = TRUE')
    expect(sql).toContain('categoria = ?')
    expect(values).toEqual(['OFICIAL', 10, 0])
  })

  it('filtra organización por cargo y distrito y devuelve solo los campos de tarjeta', async () => {
    database.execute.mockResolvedValue([[
      {
        candidato_id: 7,
        nombres_completos: 'Postulante',
        url_foto: null,
        cargo: 'DIPUTADO',
        estado_inscripcion: 'INSCRITA',
        numero_lista: 4,
        url_hoja_vida: 'https://example.test/cv',
        distrito_id: 2,
        distrito_nombre: 'Lima',
      },
    ], []])
    const filters = organizationQuerySchema.parse({ cargo: 'DIPUTADO', distritoId: '2' })
    const result = await repository.getOrganization(5, filters)
    const [sql, values] = database.execute.mock.calls[0] as [string, unknown[]]

    expect(result).toEqual([{
      candidateId: 7,
      name: 'Postulante',
      photoUrl: null,
      cargo: 'DIPUTADO',
      estadoInscripcion: 'INSCRITA',
      listNumber: 4,
      externalBiographyUrl: 'https://example.test/cv',
      district: { id: 2, name: 'Lima' },
    }])
    expect(sql).toContain('FROM postulaciones po')
    expect(sql).toContain('po.cargo = ?')
    expect(sql).toContain('po.distrito_id = ?')
    expect(sql).toContain("WHEN 'PRESIDENTE' THEN 1")
    expect(sql).toContain("WHEN 'VICEPRESIDENTE_1' THEN 2")
    expect(sql).toContain("WHEN 'VICEPRESIDENTE_2' THEN 3")
    expect(sql).toContain('po.estado_inscripcion')
    expect(values).toEqual([5, 'DIPUTADO', 2])
    expect(JSON.stringify(result)).not.toContain('dni')
  })

  it('incluye únicamente propuestas verificadas y las filtra por partido y tema', async () => {
    database.execute.mockResolvedValue([[
      {
        partido_id: 5,
        nombre_oficial: 'Partido',
        plan_id: 8,
        periodo: '2026-2031',
        url_pdf: 'https://example.test/plan.pdf',
        propuesta_id: 11,
        titulo_corto: 'Propuesta',
        resumen_conciso: 'Resumen',
        cita_textual: 'Cita literal.',
        pagina_pdf_inicio: 12,
        meta_texto: null,
        tiene_meta: 1,
        tiene_plazo: 0,
        tiene_presupuesto: 1,
        tiene_responsable: 0,
        verificacion: 'AUTOMATICA',
        tema_id: 3,
        dimension: 'SOCIAL',
        tema_nombre: 'Educación',
        tema_principal_id: 3,
        tema_principal_dimension: 'SOCIAL',
        tema_principal_nombre: 'Educación',
        es_principal: 1,
        indicador_count: 2,
        fuente_id: null,
      },
    ], []])
    const result = await repository.getVerifiedProposals([5], [3])
    const [sql, values] = database.execute.mock.calls[0] as [string, unknown[]]

    expect(sql).toContain('pr.verificada = TRUE')
    expect(sql).toContain('t.tema_id IN (?)')
    expect(values).toEqual([5, 3])
    expect(result[0]).toMatchObject({
      partyId: 5,
      proposalId: 11,
      pdfStartPage: 12,
      hasMeta: true,
      indicatorCount: 2,
      verificacion: 'AUTOMATICA',
      temaPrincipal: { id: 3, dimension: 'SOCIAL', nombre: 'Educación' },
      source: null,
    })

  })

  it('calcula total y verificadas/no verificadas por partido y tema', async () => {
    database.execute.mockResolvedValueOnce([[
      {
        partido_id: 10,
        tema_id: 3,
        plan_count: 1,
        total: 5,
        verificadas: 3,
        no_verificadas: 2,
      },
    ], []])

    const result = await repository.getComparisonProposalStats([10], [3])
    const [sql, values] = database.execute.mock.calls[0] as [string, unknown[]]

    expect(result).toEqual([{
      partyId: 10,
      topicId: 3,
      planLoaded: true,
      total: 5,
      verificadas: 3,
      no_verificadas: 2,
    }])
    expect(sql).toContain('pr.verificada = TRUE')
    expect(sql).toContain('pr.verificada = FALSE')
    expect(sql).toContain('pt.es_principal = TRUE')
    expect(values).toEqual([10, 3])
  })

  it('incluye verificacion en el endpoint de plan', async () => {
    database.execute
      .mockResolvedValueOnce([[
        {
          plan_id: 8,
          periodo: '2026-2031',
          url_pdf: 'documents/planes/plan.pdf',
          total_paginas: 36,
          fuente_id: null,
        },
      ], []])
      .mockResolvedValueOnce([[
        {
          propuesta_id: 11,
          plan_id: 8,
          titulo_corto: 'Propuesta',
          resumen_conciso: 'Resumen documentado.',
          cita_textual: 'Cita literal.',
          seccion_documento: null,
          pagina_pdf_inicio: 12,
          meta_texto: null,
          tiene_meta: 0,
          tiene_plazo: 0,
          tiene_presupuesto: 0,
          tiene_responsable: 0,
          verificada: 1,
          verificacion: 'AUTOMATICA',
          tema_id: null,
        },
      ], []])
      .mockResolvedValueOnce([[
        {
          plan_id: 8,
          tema_id: 3,
          dimension: 'SOCIAL',
          nombre: 'Educación',
          total: 3,
          verificadas: 1,
          no_verificadas: 2,
        },
      ], []])
      .mockResolvedValueOnce([[], []])
      .mockResolvedValueOnce([[], []])

    const result = await repository.getPartyPlan(5, partyPlanQuerySchema.parse({}))
    const proposalQuery = database.execute.mock.calls[1]?.[0] as string

    expect(proposalQuery).toContain('pr.verificacion')
    expect(result[0]?.proposals[0]).toMatchObject({
      verified: true,
      verificacion: 'AUTOMATICA',
    })
    expect(result[0]?.topicStats).toContainEqual({
      topicId: 3,
      dimension: 'SOCIAL',
      topic: 'Educación',
      total: 3,
      verificadas: 1,
      no_verificadas: 2,
    })
    expect(database.execute.mock.calls[2]?.[0]).toContain('no_verificadas')
  })

  it('normaliza filtros de plan y no pasa nombres de columnas desde query params', () => {
    expect(partyPlanQuerySchema.parse({ dimension: 'AMBIENTAL', topicId: '4' })).toEqual({
      dimension: 'AMBIENTAL',
      topicId: 4,
    })
    expect(partyPlanQuerySchema.safeParse({ dimension: 'APROBADA' }).success).toBe(false)
  })
})
