import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { inspectExistingUniqueConflicts } from './uniqueConflictCheck.js'
import { collectionSchemas, validateCorpusData } from './v2Schemas.js'
import { topicCatalog } from './topicCatalog.js'

function corpusWithSource(externalId: string) {
  const raw: Record<string, unknown> = Object.fromEntries(
    Object.keys(collectionSchemas).map((collection) => [collection, []]),
  )
  raw.temas = topicCatalog.map((topic) => ({ ...topic }))
  raw.fuentes = [{
    externalId,
    nombre: 'Jurado Nacional de Elecciones (JNE)',
    categoria: 'OFICIAL',
    subtipo: 'PLAN DE GOBIERNO',
    url_principal: 'https://plataformaelectoral.jne.gob.pe/',
  }]
  const result = validateCorpusData(raw)
  expect(result.errors).toEqual([])
  return result.data
}

function fakeReadConnection(
  mapped = false,
  extraMapRows: Array<Record<string, unknown>> = [],
  partyRows: Array<Record<string, unknown>> = [],
) {
  const indexRows = [
    { table_name: 'fuentes', index_name: 'PRIMARY', column_name: 'fuente_id', sequence: 1 },
    { table_name: 'fuentes', index_name: 'uq_fuente_nombre', column_name: 'nombre', sequence: 1 },
  ]
  const mapRows = [
    ...(mapped ? [{
      table_name: 'fuentes',
      external_id: 'fuente:existing',
      internal_id: 5,
      record_key_json: JSON.stringify({ fuente_id: 5 }),
    }] : []),
    ...extraMapRows,
  ]
  const execute = vi.fn(async (sql: string, values: unknown[] = []) => {
    if (sql.includes('information_schema.STATISTICS')) {
      return [indexRows as unknown as RowDataPacket[], []]
    }
    if (sql.includes('FROM corpus_import_map')) {
      return [mapRows as unknown as RowDataPacket[], []]
    }
    if (sql.includes('FROM partidos')) {
      return [partyRows as unknown as RowDataPacket[], []]
    }
    if (sql.includes('FROM `fuentes`')) {
      const matches = values[0] === 'Jurado Nacional de Elecciones (JNE)'
        ? [{ fuente_id: 5 }]
        : []
      return [matches as unknown as RowDataPacket[], []]
    }
    throw new Error(`Consulta no esperada en prueba: ${sql}`)
  })
  return {
    connection: { execute } as unknown as Pick<PoolConnection, 'execute'>,
    execute,
  }
}

describe('comprobación de claves únicas existentes', () => {
  it('detecta un choque de nombre de fuente existente sin ejecutar escrituras', async () => {
    const fake = fakeReadConnection()

    const result = await inspectExistingUniqueConflicts(
      fake.connection,
      corpusWithSource('fuente:new-jne'),
    )

    expect(result.uniqueConflicts).toEqual([{
      collection: 'fuentes',
      table: 'fuentes',
      index: 'uq_fuente_nombre',
      columns: ['nombre'],
      externalId: 'fuente:new-jne',
      existingKey: { fuente_id: 5 },
    }])
    expect(fake.execute.mock.calls.every(([sql]) => sql.trimStart().startsWith('SELECT')))
      .toBe(true)
  })

  it('no reporta colisión cuando el externalId apunta a la misma fila existente', async () => {
    const fake = fakeReadConnection(true)
    const data = corpusWithSource('fuente:existing')

    const result = await inspectExistingUniqueConflicts(fake.connection, data)

    expect(result.uniqueConflicts).toEqual([])
  })

  it('limita la inspección de índices y mapas a las tablas del alcance de planes', async () => {
    const fake = fakeReadConnection()

    await inspectExistingUniqueConflicts(
      fake.connection,
      corpusWithSource('fuente:plan'),
      'planes',
    )

    const indexQuery = fake.execute.mock.calls.find(([sql]) =>
      sql.includes('information_schema.STATISTICS'),
    )
    const mapQuery = fake.execute.mock.calls.find(([sql]) =>
      sql.includes('FROM corpus_import_map'),
    )
    expect(indexQuery?.[0]).toContain('TABLE_NAME IN')
    expect(indexQuery?.[1]).toContain('fuentes')
    expect(indexQuery?.[1]).not.toContain('candidatos')
    expect(mapQuery?.[0]).toContain('WHERE table_name IN')
    expect(mapQuery?.[1]).toContain('fuentes')
    expect(mapQuery?.[1]).not.toContain('candidatos')
  })

  it('incluye los mapeos externos necesarios al revisar el alcance de candidatos', async () => {
    const raw: Record<string, unknown> = Object.fromEntries(
      Object.keys(collectionSchemas).map((collection) => [collection, []]),
    )
    raw.candidatos = [{
      externalId: 'candidato:uno',
      nombres_completos: 'Persona de prueba',
      verificado: true,
    }]
    raw.postulaciones = [{
      externalId: 'postulacion:uno',
      candidato_ref: 'candidato:uno',
      partido_ref: 'partido:uno',
      cargo: 'PRESIDENTE',
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 0,
    }]
    const validation = validateCorpusData(raw, 'candidatos')
    expect(validation.errors).toEqual([])

    const fake = fakeReadConnection(false, [
      {
        table_name: 'partidos',
        external_id: 'partido:uno',
        internal_id: 10,
        record_key_json: JSON.stringify({ partido_id: 10 }),
      },
      {
        table_name: 'distritos_electorales',
        external_id: 'distrito:nivel-nacional',
        internal_id: 1,
        record_key_json: JSON.stringify({ distrito_id: 1 }),
      },
    ])

    await inspectExistingUniqueConflicts(
      fake.connection,
      validation.data,
      'candidatos',
    )

    const mapQuery = fake.execute.mock.calls.find(([sql]) =>
      sql.includes('FROM corpus_import_map'),
    )
    expect(mapQuery?.[1]).toEqual(expect.arrayContaining([
      'candidatos',
      'postulaciones',
      'candidato_hoja_vida',
      'candidato_trayectoria',
      'candidato_declaraciones',
      'partidos',
      'distritos_electorales',
      'fuentes',
    ]))
    expect(mapQuery?.[1]).not.toContain('planes_gobierno')
  })

  it('falla en dry-run si una referencia no existe en el mapa', async () => {
    const raw: Record<string, unknown> = Object.fromEntries(
      Object.keys(collectionSchemas).map((collection) => [collection, []]),
    )
    raw.candidatos = [{
      externalId: 'candidato:uno',
      nombres_completos: 'Persona de prueba',
      verificado: true,
    }]
    raw.postulaciones = [{
      externalId: 'postulacion:uno',
      candidato_ref: 'candidato:uno',
      partido_ref: 'partido:sin-mapa',
      cargo: 'PRESIDENTE',
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 0,
    }]
    const validation = validateCorpusData(raw, 'candidatos')
    const fake = fakeReadConnection()

    await expect(inspectExistingUniqueConflicts(
      fake.connection,
      validation.data,
      'candidatos',
    )).rejects.toThrow('No existe el mapeo de partidos[externalId=partido:sin-mapa]')
  })

  it('resuelve un externalId de partido alternativo por nombre_oficial', async () => {
    const raw: Record<string, unknown> = Object.fromEntries(
      Object.keys(collectionSchemas).map((collection) => [collection, []]),
    )
    raw.candidatos = [{
      externalId: 'candidato:uno',
      nombres_completos: 'Persona de prueba',
      verificado: true,
    }]
    raw.postulaciones = [{
      externalId: 'postulacion:uno',
      candidato_ref: 'candidato:uno',
      partido_ref: 'partido:partido-sicreo',
      cargo: 'PRESIDENTE',
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 0,
    }]
    const validation = validateCorpusData(raw, 'candidatos')
    const fake = fakeReadConnection(false, [
      {
        table_name: 'distritos_electorales',
        external_id: 'distrito:nivel-nacional',
        internal_id: 1,
        record_key_json: JSON.stringify({ distrito_id: 1 }),
      },
    ], [{
      partido_id: 10,
      nombre_oficial: 'Partido Político SíCreo',
    }])

    await expect(inspectExistingUniqueConflicts(
      fake.connection,
      validation.data,
      'candidatos',
    )).resolves.toMatchObject({ uniqueConflicts: [] })
  })
})
