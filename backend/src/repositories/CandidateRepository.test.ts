import { beforeEach, describe, expect, it, vi } from 'vitest'

const database = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock('../db/pool.js', () => ({ pool: database }))
vi.mock('../db/transaction.js', () => ({ getScopedConnection: () => null }))

import { CandidateRepository } from './CandidateRepository.js'

describe('CandidateRepository', () => {
  beforeEach(() => database.execute.mockReset())

  it('lista la fórmula presidencial en orden de cargo dentro de cada partido', async () => {
    database.execute.mockResolvedValue([[
      {
        candidato_id: 14,
        nombres_completos: 'Persona de prueba',
        url_foto: null,
        cargo: 'PRESIDENTE',
        estado_inscripcion: 'INSCRITA',
        partido_id: 3,
        nombre_oficial: 'Partido de prueba',
        siglas: 'PDP',
        url_logo: null,
      },
    ], []])

    const result = await new CandidateRepository().listCandidates("x%' OR 1=1 --")
    const [sql, values] = database.execute.mock.calls[0] as [string, unknown[]]

    expect(result).toMatchObject([{
      id: 14,
      name: 'Persona de prueba',
      cargo: 'PRESIDENTE',
      estadoInscripcion: 'INSCRITA',
      party: { id: 3, name: 'Partido de prueba' },
    }])
    expect(sql).toContain("po.cargo IN ('PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2')")
    expect(sql).toContain('ORDER BY p.nombre_oficial')
    expect(sql).toContain("FIELD(po.cargo, 'PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2')")
    expect(sql).toContain('c.nombres_completos LIKE ?')
    expect(sql).not.toContain('dni')
    expect(values).toEqual(["%x%' OR 1=1 --%"])
  })

  it('compone el perfil presidencial sin seleccionar ni devolver DNI', async () => {
    database.execute
      .mockResolvedValueOnce([[
        {
          candidato_id: 14,
          nombres_completos: 'Persona de prueba',
          url_foto: 'https://example.test/foto.jpg',
          cargo: 'PRESIDENTE',
          estado_inscripcion: 'INSCRITA',
          partido_id: 3,
          nombre_oficial: 'Partido de prueba',
          siglas: 'PDP',
          descripcion_corta: 'Descripción',
          url_logo: null,
        },
      ], []])
      .mockResolvedValueOnce([[
        {
          fecha_nacimiento: '1980-01-02',
          lugar_nacimiento: null,
          grado_academico_maximo: 'Universitario',
          educacion_tecnica: null,
          estudios_posgrado: null,
          anio_declaracion: 2026,
          ingresos_totales: '0.00',
          ingresos_publicos: null,
          ingresos_privados: null,
          valor_inmuebles: null,
          cantidad_inmuebles: null,
          valor_muebles: null,
          cantidad_vehiculos: null,
          acciones_empresas: null,
          fuente_id: null,
        },
      ], []])
      .mockResolvedValueOnce([[
        { trayectoria_id: 2, categoria: 'LABORAL', anio_inicio: 2010, anio_fin: null, cargo_o_puesto: 'Docente', institucion: 'Institución', nota: null },
      ], []])
      .mockResolvedValueOnce([[], []])
      .mockResolvedValueOnce([[
        {
          caso_id: 9,
          titulo: 'Caso documentado',
          resumen_corto: 'Resumen documentado',
          origen: 'PERIODISTICA',
          estado_caso: 'INVESTIGACION',
          fecha_publicacion: '2026-02-01',
          url_noticia: 'https://example.test/noticia',
          verificado_en: '2026-02-02',
          fuente_id: 5,
          fuente_nombre: 'Medio de prueba',
          fuente_categoria: 'TERCIARIA',
          fuente_subtipo: 'NOTICIA',
          fuente_url_principal: 'https://example.test',
        },
      ], []])
      .mockResolvedValueOnce([[], []])

    const profile = await new CandidateRepository().getCandidateProfile(14)
    const firstQuery = database.execute.mock.calls[0]?.[0] as string

    expect(profile).toMatchObject({
      id: 14,
      name: 'Persona de prueba',
      cargo: 'PRESIDENTE',
      party: { id: 3, name: 'Partido de prueba' },
      hojaVida: { fechaNacimiento: '1980-01-02', gradoAcademicoMaximo: 'Universitario' },
      trayectoria: [{ id: 2, cargoOPuesto: 'Docente' }],
      declaraciones: null,
      casos: [{
        id: 9,
        estado: 'INVESTIGACION',
        estadoCaso: 'INVESTIGACION',
        verificadoEn: '2026-02-02',
      }],
      videos: [],
    })
    expect(profile).not.toHaveProperty('dni')
    expect(firstQuery).not.toMatch(/\bdni\b/i)
    const caseQuery = database.execute.mock.calls[4]?.[0] as string
    expect(caseQuery).toContain('cv.verificado_en IS NOT NULL')
  })

  it('devuelve null si el identificador no corresponde a una candidatura de fórmula', async () => {
    database.execute.mockResolvedValue([[], []])
    await expect(new CandidateRepository().getCandidateProfile(404)).resolves.toBeNull()
    expect(database.execute).toHaveBeenCalledTimes(1)
  })
})
