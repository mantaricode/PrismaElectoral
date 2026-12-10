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

function fakeProvider(
  failOnName?: string,
  initialTopics: Array<{ tema_id: number; dimension: string; nombre: string }> = [],
  initialCandidates: Array<Record<string, unknown>> = [],
  existingParties: Array<{ partido_id: number; nombre_oficial: string }> = [],
) {
  const identities = new Map<string, StoredIdentity>()
  const rows = new Map<string, Array<Record<string, unknown>>>()
  if (initialTopics.length > 0) rows.set('temas', initialTopics.map((topic) => ({ ...topic })))
  if (initialCandidates.length > 0) rows.set('candidatos', initialCandidates.map((row) => ({ ...row })))
  let nextId = Math.max(0, ...initialTopics.map(({ tema_id }) => tema_id))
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
      if (statement.startsWith('SELECT distrito_id, nombre FROM distritos_electorales')) {
        return [[{ distrito_id: 1, nombre: 'Nivel Nacional' }], []]
      }
      if (statement.startsWith('SELECT partido_id, nombre_oficial FROM partidos')) {
        return [existingParties, []]
      }
      if (statement.startsWith('SELECT tema_id FROM temas WHERE dimension = ? AND nombre = ?')) {
        const [dimension, name] = values
        const match = (rows.get('temas') ?? []).find((row) =>
          row.dimension === dimension &&
          String(row.nombre).toLocaleLowerCase('es') === String(name).toLocaleLowerCase('es'))
        return [match ? [{ tema_id: match.tema_id }] : [], []]
      }
      if (statement.startsWith('SELECT propuesta_id FROM propuesta_tema')) {
        const [propuestaId, temaId] = values
        const match = (rows.get('propuesta_tema') ?? []).find((row) =>
          Array.isArray(row.values) &&
          row.values[0] === propuestaId &&
          row.values[1] === temaId)
        return [match ? [{ propuesta_id: propuestaId }] : [], []]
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
      if (statement.startsWith('UPDATE `temas`')) {
        const [dimension, nombre, temaId] = values
        const topic = (rows.get('temas') ?? []).find((row) => row.tema_id === temaId)
        if (topic) Object.assign(topic, { dimension, nombre })
        return [{ affectedRows: topic ? 1 : 0 }, []]
      }
      if (statement.startsWith('UPDATE `propuesta_tema`')) {
        const [principal, propostaId, temaId] = values
        const relation = (rows.get('propuesta_tema') ?? []).find((row) =>
          Array.isArray(row.values) &&
          row.values[0] === propostaId &&
          row.values[1] === temaId)
        if (relation && Array.isArray(relation.values)) {
          relation.values[2] = principal
        }
        return [{ affectedRows: relation ? 1 : 0 }, []]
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
  it('reutiliza el tema por dimensión y nombre cuando cambia el externalId del catálogo', async () => {
    const fake = fakeProvider(undefined, [{
      tema_id: 91,
      dimension: 'SOCIAL',
      nombre: 'SALUD',
    }])
    const importer = new CorpusImporterV2(fake.provider)

    await importer.apply(corpusWithSources([]))

    expect(fake.rows.get('temas')?.find(({ tema_id }) => tema_id === 91)?.nombre).toBe('Salud')
    expect(fake.identities.get('temas:tema:catalogo:salud')).toMatchObject({
      internal_id: 91,
      record_key_json: JSON.stringify({ tema_id: 91 }),
    })
    expect(fake.connection.execute.mock.calls.some(([sql, values]) =>
      sql.startsWith('INSERT INTO `temas`') && values?.[1] === 'Salud',
    )).toBe(false)
  })

  it('reutiliza una relación temática existente cuando cambia su externalId', async () => {
    const fake = fakeProvider()
    const importer = new CorpusImporterV2(fake.provider)
    const data = corpusWithSources([])
    data.partidos = [{
      externalId: 'partido:uno',
      nombre_oficial: 'Partido de prueba',
    }]
    data.planes_gobierno = [{
      externalId: 'plan:uno',
      partido_ref: 'partido:uno',
      periodo: '2026',
      url_pdf: 'documents/plan.pdf',
      total_paginas: 1,
      fuente_ref: null,
    }]
    data.propuestas = [{
      externalId: 'propuesta:uno',
      plan_ref: 'plan:uno',
      titulo_corto: 'Propuesta',
      resumen_conciso: 'Resumen.',
      cita_textual: 'Cita.',
      pagina_pdf_inicio: 1,
      verificada: true,
    }]
    data.propuesta_tema = [{
      externalId: 'relacion:anterior',
      propuesta_ref: 'propuesta:uno',
      tema_ref: 'tema:catalogo:salud',
      es_principal: true,
    }]

    await importer.apply(data)
    const replacement = {
      ...data,
      propuesta_tema: [{
        ...data.propuesta_tema[0]!,
        externalId: 'relacion:catalogo',
      }],
    }
    await importer.apply(replacement)

    expect(fake.connection.execute.mock.calls.filter(([sql]) =>
      sql.startsWith('INSERT INTO `propuesta_tema`'),
    )).toHaveLength(1)
    expect(fake.connection.execute.mock.calls.filter(([sql]) =>
      sql.startsWith('UPDATE `propuesta_tema`'),
    )).toHaveLength(1)
    expect(fake.identities.get('propuesta_tema:relacion:catalogo')?.record_key_json)
      .toBe(fake.identities.get('propuesta_tema:relacion:anterior')?.record_key_json)
  })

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

  it('apply con alcance de planes deja intactas las filas de personas', async () => {
    const existingCandidate = {
      candidato_id: 77,
      nombres_completos: 'Registro existente',
    }
    const fake = fakeProvider(undefined, [], [existingCandidate])
    const importer = new CorpusImporterV2(fake.provider)
    const data = corpusWithSources([])
    data.candidatos = [{
      externalId: 'candidato:pendiente',
      nombres_completos: 'Persona pendiente',
      verificado: false,
    }]
    data.postulaciones = [{
      externalId: 'postulacion:pendiente',
      candidato_ref: 'candidato:pendiente',
      partido_ref: 'partido:uno',
      cargo: 'PRESIDENTE',
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 0,
    }]
    data.candidato_hoja_vida = [{
      externalId: 'hoja-vida:malformada',
      candidato_ref: 'candidato:pendiente',
    }]

    const result = await importer.apply(data, 'planes')

    expect(result.status).toBe('COMPLETED')
    expect(result.counts.candidatos).toBeUndefined()
    expect(fake.rows.get('candidatos')).toEqual([existingCandidate])
    expect(fake.connection.execute.mock.calls.some(([sql]) =>
      /(?:INSERT INTO|UPDATE) `(?:candidatos|postulaciones|candidato_hoja_vida)`/u.test(sql),
    )).toBe(false)
  })

  it('el alcance candidatos resuelve el distrito existente sin reescribir su mapeo', async () => {
    const fake = fakeProvider()
    fake.identities.set('distritos_electorales:distrito:nivel-nacional', {
      internal_id: 1,
      record_key_json: JSON.stringify({ distrito_id: 1 }),
    })
    const importer = new CorpusImporterV2(fake.provider)

    const result = await importer.apply(corpusWithCandidate(), 'candidatos')

    expect(result.counts).toEqual({
      candidatos: 1,
      postulaciones: 0,
      candidato_hoja_vida: 0,
      candidato_trayectoria: 0,
      candidato_declaraciones: 0,
    })
    expect(fake.connection.execute.mock.calls.some(([sql, values]) =>
      sql.startsWith('SELECT internal_id, record_key_json') &&
      values?.[0] === 'distritos_electorales' &&
      values?.[1] === 'distrito:nivel-nacional',
    )).toBe(true)
    expect(fake.connection.execute.mock.calls.some(([sql, values]) =>
      sql.startsWith('INSERT INTO corpus_import_map') &&
      values?.[0] === 'distritos_electorales',
    )).toBe(false)
  })

  it('resuelve un alias de partido por nombre y registra el externalId en el mapa', async () => {
    const fake = fakeProvider(undefined, [], [], [{
      partido_id: 10,
      nombre_oficial: 'Partido Político SíCreo',
    }])
    fake.identities.set('distritos_electorales:distrito:nivel-nacional', {
      internal_id: 1,
      record_key_json: JSON.stringify({ distrito_id: 1 }),
    })
    const importer = new CorpusImporterV2(fake.provider)
    const data = corpusWithCandidate()
    data.postulaciones = [{
      externalId: 'postulacion:uno',
      candidato_ref: 'candidato:sin-documento',
      partido_ref: 'partido:partido-sicreo',
      cargo: 'PRESIDENTE',
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 0,
      estado_inscripcion: 'INSCRITA',
      url_hoja_vida: null,
    }]

    await importer.apply(data, 'candidatos')

    expect(fake.identities.get('partidos:partido:partido-sicreo')).toMatchObject({
      internal_id: 10,
      record_key_json: JSON.stringify({ partido_id: 10 }),
    })
    expect(fake.connection.execute.mock.calls.some(([sql]) =>
      sql.startsWith('INSERT INTO `partidos`'),
    )).toBe(false)
  })
})
