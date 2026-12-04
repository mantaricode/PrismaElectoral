import type { PoolConnection } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { CorpusImporterV2 } from './corpusImporterV2.js'
import { collectionSchemas, validateCorpusData } from './v2Schemas.js'
import { topicCatalog } from './topicCatalog.js'

type StoredIdentity = {
  internal_id: number | null
  record_key_json: string
}

function corpusWithSources(names: string[]) {
  const raw: Record<string, unknown> = Object.fromEntries(
    Object.keys(collectionSchemas).map((collection) => [collection, []]),
  )
  raw.temas = topicCatalog.map((topic) => ({ ...topic }))
  raw.fuentes = names.map((name, index) => ({
    externalId: `fuente:${index + 1}`,
    nombre: name,
    categoria: 'OFICIAL',
    subtipo: 'PDF',
    descripcion_uso: null,
    url_principal: `https://example.test/${index + 1}.pdf`,
    url_icono: null,
    en_directorio: true,
  }))
  const result = validateCorpusData(raw)
  expect(result.errors).toEqual([])
  return result.data
}

function corpusWithCandidate() {
  const raw: Record<string, unknown> = Object.fromEntries(
    Object.keys(collectionSchemas).map((collection) => [collection, []]),
  )
  raw.temas = topicCatalog.map((topic) => ({ ...topic }))
  raw.candidatos = [{
    externalId: 'candidato:sin-documento',
    nombres_completos: 'Persona de prueba',
    verificado: true,
  }]
  const result = validateCorpusData(raw)
  expect(result.errors).toEqual([])
  return result.data
}

function corpusWithUnverifiedFormulaCandidate() {
  const raw: Record<string, unknown> = Object.fromEntries(
    Object.keys(collectionSchemas).map((collection) => [collection, []]),
  )
  raw.temas = topicCatalog.map((topic) => ({ ...topic }))
  raw.partidos = [{ externalId: 'partido:uno', nombre_oficial: 'Partido de prueba' }]
  raw.candidatos = [{
    externalId: 'candidato:formula-uno',
    nombres_completos: 'Persona de prueba',
    verificado: false,
  }]
  raw.postulaciones = [{
    externalId: 'postulacion:formula-uno',
    candidato_ref: 'candidato:formula-uno',
    partido_ref: 'partido:uno',
    cargo: 'PRESIDENTE',
    distrito_ref: 'distrito:nivel-nacional',
    numero_lista: 0,
  }]
  const result = validateCorpusData(raw)
  expect(result.errors).toEqual([])
  return result.data
}

function fakeProvider(failOnName?: string) {
  const identities = new Map<string, StoredIdentity>()
  const rows = new Map<string, Array<Record<string, unknown>>>()
  let nextId = 0
  let snapshot: {
    identities: Map<string, StoredIdentity>
    rows: Map<string, Array<Record<string, unknown>>>
    nextId: number
  } | undefined
  const connection = {
    beginTransaction: vi.fn(async () => {
      snapshot = {
        identities: new Map(identities),
        rows: new Map([...rows].map(([table, tableRows]) => [
          table,
          tableRows.map((row) => ({ ...row })),
        ])),
        nextId,
      }
    }),
    commit: vi.fn(async () => undefined),
    rollback: vi.fn(async () => {
      if (!snapshot) return
      identities.clear()
      for (const [key, identity] of snapshot.identities) identities.set(key, identity)
      rows.clear()
      for (const [table, tableRows] of snapshot.rows) rows.set(table, tableRows)
      nextId = snapshot.nextId
    }),
    release: vi.fn(),
    execute: vi.fn(async (sql: string, values: unknown[] = []): Promise<[unknown, unknown]> => {
      const statement = sql.trimStart()
      if (statement.startsWith('SELECT 1 FROM corpus_import_map')) return [[], []]
      if (statement.startsWith('SELECT distrito_id FROM distritos_electorales')) {
        return [[{ distrito_id: 1 }], []]
      }
      if (statement.startsWith('SELECT internal_id, record_key_json')) {
        const key = `${String(values[0])}:${String(values[1])}`
        const identity = identities.get(key)
        return [identity ? [identity] : [], []]
      }
      if (statement.startsWith('SELECT internal_id FROM corpus_import_map')) {
        const key = `${String(values[0])}:${String(values[1])}`
        const identity = identities.get(key)
        return [identity ? [{ internal_id: identity.internal_id }] : [], []]
      }
      if (statement.startsWith('INSERT INTO corpus_import_map')) {
        const [table, externalId, internalId, recordKey] = values as [string, string, number | null, string]
        identities.set(`${table}:${externalId}`, {
          internal_id: internalId,
          record_key_json: recordKey,
        })
        return [{ affectedRows: 1 }, []]
      }
      if (statement.startsWith('INSERT INTO `')) {
        const table = statement.match(/^INSERT INTO `([^`]+)`/)?.[1]
        if (!table) throw new Error(`Tabla no esperada en prueba: ${sql}`)
        if (table === 'fuentes' && values[0] === failOnName) {
          throw new Error('Fallo de inserción simulado.')
        }
        nextId += 1
        rows.set(table, [...(rows.get(table) ?? []), { values }])
        return [{ insertId: nextId }, []]
      }
      if (statement.startsWith('UPDATE `')) return [{ affectedRows: 1 }, []]
      throw new Error(`Consulta no esperada en prueba: ${sql}`)
    }),
  }
  const provider = {
    getConnection: vi.fn(async () => connection as unknown as PoolConnection),
  }
  return { provider, connection, identities, rows }
}

describe('CorpusImporterV2', () => {
  it('reutiliza los IDs externos en una segunda ejecución', async () => {
    const fake = fakeProvider()
    const importer = new CorpusImporterV2(fake.provider)
    const data = corpusWithSources(['Fuente de prueba'])

    await importer.apply(data)
    const second = await importer.apply(data)

    const sourceInserts = fake.connection.execute.mock.calls.filter(([sql]) =>
      sql.startsWith('INSERT INTO `fuentes`'),
    )
    const sourceUpdates = fake.connection.execute.mock.calls.filter(([sql]) =>
      sql.startsWith('UPDATE `fuentes`'),
    )
    expect(sourceInserts).toHaveLength(1)
    expect(sourceUpdates).toHaveLength(1)
    expect(second.total).toBe(topicCatalog.length + 1)
    expect(fake.connection.commit).toHaveBeenCalledTimes(2)
    expect(fake.connection.rollback).not.toHaveBeenCalled()
  })

  it('revierte todas las escrituras cuando falla una inserción', async () => {
    const fake = fakeProvider('Falla')
    const importer = new CorpusImporterV2(fake.provider)
    const data = corpusWithSources(['Fuente válida', 'Falla'])

    await expect(importer.apply(data)).rejects.toThrow('Fallo de inserción simulado.')

    expect(fake.connection.commit).not.toHaveBeenCalled()
    expect(fake.connection.rollback).toHaveBeenCalledOnce()
    expect(fake.connection.release).toHaveBeenCalledOnce()
    expect(fake.rows.get('fuentes')).toBeUndefined()
    expect([...fake.identities.keys()].some((key) => key.startsWith('fuentes:'))).toBe(false)
  })

  it('escribe dni como NULL y no lo toma del JSON de candidatos', async () => {
    const fake = fakeProvider()
    const importer = new CorpusImporterV2(fake.provider)

    await importer.apply(corpusWithCandidate())

    const candidateInsert = fake.connection.execute.mock.calls.find(([sql]) =>
      sql.startsWith('INSERT INTO `candidatos`'),
    )
    expect(candidateInsert?.[0]).toContain('`dni`')
    expect(candidateInsert?.[1]?.[0]).toBeNull()
  })

  it('rechaza candidatos de fórmula pendientes antes de adquirir conexión', async () => {
    const fake = fakeProvider()
    const importer = new CorpusImporterV2(fake.provider)

    await expect(importer.apply(corpusWithUnverifiedFormulaCandidate()))
      .rejects.toThrow('BLOQUEO DE SEGURIDAD')

    expect(fake.provider.getConnection).not.toHaveBeenCalled()
  })
})
