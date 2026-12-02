import { beforeEach, describe, expect, it, vi } from 'vitest'

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock('../db/pool.js', () => ({ pool: { execute } }))

import { CandidateRepository, isPresidentialOffice, normalizePresidentialOffice } from './CandidateRepository.js'

describe('CandidateRepository', () => {
  beforeEach(() => execute.mockReset())

  it('normaliza denominaciones presidenciales y excluye otros cargos', () => {
    expect(normalizePresidentialOffice('Presidente de la República')).toBe('presidente de la republica')
    expect(isPresidentialOffice('Presidente de la República')).toBe(true)
    expect(isPresidentialOffice('Presidencia')).toBe(true)
    expect(isPresidentialOffice('Senador - nivel nacional')).toBe(false)
    expect(isPresidentialOffice('Diputado - Lima')).toBe(false)
  })

  it('consulta solo candidaturas presidenciales de las Elecciones Generales 2026', async () => {
    execute.mockResolvedValue([[
      {
        id: 27, persona_id: 8, nombre_completo: 'Persona presidencial',
        cargo_postulado: 'Presidente de la República', eleccion_id: 19,
        eleccion_nombre: 'Elecciones Generales de Perú 2026', partido_id: 3,
        partido_nombre: 'Partido', partido_descripcion: null,
      },
    ], []])

    const candidates = await new CandidateRepository().listPresidential()
    const [sql, values] = execute.mock.calls[0] as [string, unknown[]]

    expect(sql).toContain("LOWER(TRIM(ca.cargo_postulado)) = 'presidente de la republica'")
    expect(sql).toContain("e.tipo_eleccion = 'GENERAL'")
    expect(sql).toContain('YEAR(e.fecha_votacion) = 2026')
    expect(values).toEqual([])
    expect(candidates).toHaveLength(1)
  })

  it('filtra propuestas por candidaturas, planes de elección-partido y el tema seleccionado', async () => {
    execute.mockResolvedValue([[
      {
        id: 101, candidatura_id: 10, nombre_completo: 'Candidata de prueba',
        cargo_postulado: 'Presidencia', eleccion_nombre: 'Elecciones', partido_nombre: 'Partido',
        codigo: 'ECO-1', titulo: 'Reforma tributaria', resumen: 'Simplificar impuestos.',
        objetivo: null, tema_id: 1, tema_nombre: 'Economía', fuente_id: 501,
        fuente_titulo: 'Plan de gobierno', entidad_emisora: null, fecha_publicacion: null,
        url_original: null, fuente_tipo_documento: 'PLAN_GOBIERNO',
      },
    ], []])

    const proposals = await new CandidateRepository().getProposals([10, 20], [1])
    const [sql, values] = execute.mock.calls[0] as [string, unknown[]]

    expect(sql).toContain('FROM candidaturas ca')
    expect(sql).toContain('pg.eleccion_id = ca.eleccion_id AND pg.partido_id = ca.partido_id')
    expect(sql).toContain('JOIN propuestas pr ON pr.plan_id = pg.id')
    expect(sql).toContain('pr.verificada = TRUE')
    expect(sql).toContain('pr.poblacion_objetivo')
    expect(sql).toContain('pr.alcance_territorial')
    expect(sql).toContain('pr.plazo_general')
    expect(sql).not.toContain('pr.candidato_id')
    expect(sql).toContain('INNER JOIN propuesta_tema pt')
    expect(sql).toContain('pt.tema_id IN (?)')
    expect(sql).toContain('INNER JOIN temas t ON t.id = pt.tema_id')
    expect(values).toEqual([1, 10, 20])
    expect(proposals).toHaveLength(1)
    expect(proposals[0]?.topics).toEqual([{ id: 1, name: 'Economía', isPrimary: false }])
    expect(proposals[0]?.sources).toMatchObject([{ id: 501 }])
  })

  it('preserva el mismo plan para dos candidaturas distintas sin mezclar sus identidades', async () => {
    execute.mockResolvedValue([[
      { id: 101, candidatura_id: 10, nombre_completo: 'Persona A', partido_nombre: 'Partido A', eleccion_nombre: 'Elección', cargo_postulado: 'Presidencia', codigo: 'A', titulo: 'Propuesta', resumen: 'Resumen', objetivo: null },
      { id: 101, candidatura_id: 20, nombre_completo: 'Persona B', partido_nombre: 'Partido B', eleccion_nombre: 'Elección', cargo_postulado: 'Presidencia', codigo: 'A', titulo: 'Propuesta', resumen: 'Resumen', objetivo: null },
    ], []])

    const proposals = await new CandidateRepository().getProposals([10, 20])
    expect(proposals.map(({ candidacyId, candidateName }) => [candidacyId, candidateName])).toEqual([
      [10, 'Persona A'],
      [20, 'Persona B'],
    ])
  })

  it('obtiene planes por elección y partido y sus fuentes desde plan_fuente', async () => {
    execute.mockResolvedValue([[], []])
    await new CandidateRepository().getPlans(7)
    const [sql, values] = execute.mock.calls[0] as [string, unknown[]]

    expect(sql).toContain('pg.eleccion_id = ca.eleccion_id AND pg.partido_id = ca.partido_id')
    expect(sql).toContain('LEFT JOIN plan_fuente pf ON pf.plan_id = pg.id')
    expect(values).toEqual([7])
  })

  it('recupera acciones e indicadores sin agregar candidato_id a propuestas', async () => {
    execute.mockImplementation(async (query: unknown) => {
      const sql = typeof query === 'string' ? query : ''
      if (sql.includes('FROM propuesta_acciones')) {
        return [[{ id: 1, propuesta_id: 101, descripcion: 'Acción de prueba', orden: 1 }], []]
      }
      if (sql.includes('FROM propuesta_indicadores')) {
        return [[{ id: 2, propuesta_id: 101, nombre: 'Meta', valor_objetivo: '10.0000' }], []]
      }
      return [[{
        id: 101, candidatura_id: 10, nombre_completo: 'Persona', partido_nombre: 'Partido',
        eleccion_nombre: 'Elección', cargo_postulado: 'Presidencia', codigo: 'X-1',
        titulo: 'Propuesta', resumen: 'Resumen', objetivo: null, tema_id: null,
        fuente_id: null, evidencia_id: null,
      }], []]
    })

    const [proposal] = await new CandidateRepository().getProposals([10])
    expect(proposal?.actions).toEqual([{ id: 1, description: 'Acción de prueba', order: 1 }])
    expect(proposal?.indicators).toMatchObject([{ id: 2, name: 'Meta', targetValue: '10.0000' }])
    const proposalQuery = execute.mock.calls[0]?.[0] as string
    expect(proposalQuery).toContain('JOIN propuestas pr ON pr.plan_id = pg.id')
    expect(proposalQuery).not.toContain('pr.candidato_id')
  })

  it('busca conflictos por sus cinco entidades y fuentes mediante conflicto_fuente', async () => {
    execute.mockResolvedValue([[], []])
    await new CandidateRepository().getConflicts(4)
    const [sql, values] = execute.mock.calls[0] as [string, unknown[]]

    expect(sql).toContain('FROM candidaturas ca')
    expect(sql).toContain('JOIN conflictos_documentales cd')
    expect(sql).toContain('LEFT JOIN conflicto_fuente cfs')
    expect(sql).toContain('cd.propuesta_id IN')
    expect(sql).toContain('cd.antecedente_id IN')
    expect(values).toEqual([4])
  })

  it('no devuelve rutas locales ni hashes en el detalle público de una fuente', async () => {
    execute.mockResolvedValue([[
      {
        id: 8, titulo: 'Documento', entidad_emisora: 'Entidad', fecha_publicacion: '2026-03-04',
        url_original: 'https://example.test/documento', tipo_documento: 'INFORME',
        naturaleza: 'OFICIAL', estado_verificacion: 'VERIFICADA', numero_paginas: 12,
        observaciones: null,
      },
    ], []])

    const source = await new CandidateRepository().getSource(8)
    const query = execute.mock.calls[0]?.[0] as string

    expect(source).toMatchObject({ id: 8, title: 'Documento', nature: 'OFICIAL', pageCount: 12 })
    expect(source).not.toHaveProperty('filePath')
    expect(source).not.toHaveProperty('sha256')
    expect(query).not.toMatch(/ruta_archivo|nombre_archivo|tipo_mime|hash_sha256/)
  })
})
