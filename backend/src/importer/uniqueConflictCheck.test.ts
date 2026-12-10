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

function fakeReadConnection(mapped = false) {
  const indexRows = [
    { table_name: 'fuentes', index_name: 'PRIMARY', column_name: 'fuente_id', sequence: 1 },
    { table_name: 'fuentes', index_name: 'uq_fuente_nombre', column_name: 'nombre', sequence: 1 },
  ]
  const mapRows = mapped
    ? [{
      table_name: 'fuentes',
      external_id: 'fuente:existing',
      internal_id: 5,
      record_key_json: JSON.stringify({ fuente_id: 5 }),
    }]
    : []
  const execute = vi.fn(async (sql: string, values: unknown[] = []) => {
    if (sql.includes('information_schema.STATISTICS')) {
      return [indexRows as unknown as RowDataPacket[], []]
    }
    if (sql.includes('FROM corpus_import_map')) {
      return [mapRows as unknown as RowDataPacket[], []]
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
})
