import type { ExecuteValues } from 'mysql2'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import {
  collectionsForScope,
  tableSpecs,
  partyExternalRefMatchKey,
  partyNameMatchKey,
  type CollectionName,
  type CorpusData,
  type CorpusScope,
} from './v2Schemas.js'

type UniqueIndexRow = RowDataPacket & {
  table_name: string
  index_name: string
  column_name: string
  sequence: number
}

type ImportMapRow = RowDataPacket & {
  table_name: string
  external_id: string
  internal_id: number | null
  record_key_json: string | Record<string, number | string>
}
type PartyNameRow = RowDataPacket & {
  partido_id: number
  nombre_oficial: string
}

type Identity = {
  key: Record<string, number | string>
  internalId: number | null
  plannedNew: boolean
}

type UniqueIndex = {
  name: string
  columns: string[]
}

export type UniqueConflict = {
  collection: CollectionName
  table: string
  index: string
  columns: string[]
  externalId: string
  existingKey: Record<string, number | string>
}

export type UniqueConflictCheck = {
  uniqueConstraintsChecked: number
  uniqueConflicts: UniqueConflict[]
}

function quoteIdentifier(identifier: string) {
  if (!/^[a-z_][a-z0-9_]*$/iu.test(identifier)) {
    throw new Error(`Identificador SQL no permitido: ${identifier}`)
  }
  return `\`${identifier}\``
}

function parseIdentityKey(value: ImportMapRow['record_key_json']) {
  const parsed = typeof value === 'string' ? JSON.parse(value) as unknown : value
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El mapa de importación contiene una clave interna inválida.')
  }
  const key: Record<string, number | string> = {}
  for (const [column, internalValue] of Object.entries(parsed)) {
    if (
      !((typeof internalValue === 'number' && Number.isInteger(internalValue)) ||
        typeof internalValue === 'string')
    ) {
      throw new Error('El mapa de importación contiene una clave interna inválida.')
    }
    key[column] = internalValue
  }
  if (Object.keys(key).length === 0) {
    throw new Error('El mapa de importación contiene una clave interna inválida.')
  }
  return key
}

function mappedKey(table: string, externalId: string) {
  return `${table}\u0000${externalId}`
}

function primaryKeyFromRow(
  row: RowDataPacket,
  collection: CollectionName,
) {
  const spec = tableSpecs[collection]
  const key: Record<string, number | string> = {}
  for (const column of spec.primary) {
    const value = row[column]
    if (
      !((typeof value === 'number' && Number.isInteger(value)) ||
        typeof value === 'string')
    ) {
      throw new Error(`La clave existente de ${spec.table} no es válida.`)
    }
    key[column] = value
  }
  return key
}

function sameValue(left: unknown, right: unknown) {
  return left !== null && right !== null &&
    left !== undefined && right !== undefined &&
    String(left) === String(right)
}

function sqlValue(value: unknown): ExecuteValues {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value instanceof Date ||
    Buffer.isBuffer(value)
  ) return value
  throw new Error('El corpus contiene un valor incompatible con MariaDB.')
}

function isSameMappedRow(
  row: RowDataPacket,
  identity: Identity | undefined,
  collection: CollectionName,
) {
  if (!identity || identity.plannedNew) return false
  return tableSpecs[collection].primary.every((column) =>
    sameValue(row[column], identity.key[column] ??
      (column === tableSpecs[collection].autoIncrement ? identity.internalId : undefined)))
}

function buildRow(
  collection: CollectionName,
  item: Record<string, unknown>,
  identities: ReadonlyMap<string, Identity>,
) {
  const spec = tableSpecs[collection]
  const row: Record<string, unknown> = {}
  for (const [field, column] of Object.entries(spec.columns)) {
    if (collection === 'candidatos' && field === 'dni') {
      row[column] = null
      continue
    }
    const target = spec.references?.[field]
    if (!target) {
      row[column] = item[field] === undefined ? null : item[field]
      continue
    }
    const externalRef = item[field]
    if (externalRef === null || externalRef === undefined) {
      row[column] = null
      continue
    }
    if (typeof externalRef !== 'string') {
      throw new Error(`${collection}[externalId=${String(item.externalId)}].${field}: la referencia no es válida.`)
    }
    const targetSpec = tableSpecs[target]
    const identity = identities.get(mappedKey(targetSpec.table, externalRef))
    if (!identity) {
      throw new Error(
        `${collection}[externalId=${String(item.externalId)}].${field}: no existe el mapeo de ${targetSpec.table}[externalId=${externalRef}] en corpus_import_map.`,
      )
    }
    const targetPrimary = targetSpec.primary[0]!
    row[column] = identity?.plannedNew
      ? undefined
      : identity?.key[targetPrimary] ??
        (targetPrimary === targetSpec.autoIncrement ? identity?.internalId : undefined)
    if (!identity.plannedNew && row[column] === undefined) {
      throw new Error(
        `${collection}[externalId=${String(item.externalId)}].${field}: el mapeo de ${targetSpec.table}[externalId=${externalRef}] no contiene una clave interna válida.`,
      )
    }
  }
  return row
}

function isSafeNaturalReuse(
  collection: CollectionName,
  index: UniqueIndex,
  item: Record<string, unknown>,
  existingKey: Record<string, number | string>,
) {
  if (
    collection === 'temas' &&
    index.name === 'uq_tema' &&
    index.columns.join('\u0000') === 'dimension\u0000nombre'
  ) return true

  if (
    collection === 'distritos_electorales' &&
    index.name === 'uq_distrito' &&
    item.externalId === 'distrito:nivel-nacional' &&
    item.nombre === 'Nivel Nacional' &&
    existingKey.distrito_id === 1
  ) return true

  return collection === 'propuesta_tema' &&
    index.name === 'PRIMARY' &&
    index.columns.join('\u0000') === 'propuesta_id\u0000tema_id'
}

function identityFromExistingRow(
  row: RowDataPacket,
  collection: CollectionName,
) {
  const spec = tableSpecs[collection]
  const key = primaryKeyFromRow(row, collection)
  const internalId = spec.autoIncrement
    ? Number(key[spec.autoIncrement])
    : null
  return { key, internalId, plannedNew: false }
}

async function addPartyReferenceAliases(
  connection: Pick<PoolConnection, 'execute'>,
  data: CorpusData,
  identities: Map<string, Identity>,
) {
  const externalIds = [...new Set(data.postulaciones
    .map((item) => item.partido_ref)
    .filter((value): value is string => typeof value === 'string'))]
  const missing = externalIds.filter((externalId) =>
    !identities.has(mappedKey(tableSpecs.partidos.table, externalId)))
  if (missing.length === 0) return

  const [partyRows] = await connection.execute<PartyNameRow[]>(
    'SELECT partido_id, nombre_oficial FROM partidos',
  )
  for (const externalId of missing) {
    const expectedKey = partyExternalRefMatchKey(externalId)
    const matches = partyRows.filter((row) =>
      partyNameMatchKey(row.nombre_oficial) === expectedKey)
    if (matches.length !== 1) {
      throw new Error(
        `No existe el mapeo de partidos[externalId=${externalId}] en corpus_import_map ni una coincidencia única por nombre_oficial.`,
      )
    }
    const partyId = Number(matches[0]!.partido_id)
    if (!Number.isInteger(partyId) || partyId < 1) {
      throw new Error(`El partido con nombre_oficial coincidente para ${externalId} no tiene partido_id válido.`)
    }
    identities.set(mappedKey(tableSpecs.partidos.table, externalId), {
      key: { partido_id: partyId },
      internalId: partyId,
      plannedNew: false,
    })
  }
}

export async function inspectExistingUniqueConflicts(
  connection: Pick<PoolConnection, 'execute'>,
  data: CorpusData,
  scope: CorpusScope = 'all',
): Promise<UniqueConflictCheck> {
  const collections = collectionsForScope(scope)
  const tables = collections.map((collection) => tableSpecs[collection].table)
  const mapTables = [...new Set([
    ...tables,
    ...collections.flatMap((collection) =>
      Object.values(tableSpecs[collection].references ?? {})
        .map((target) => tableSpecs[target].table)),
  ])]
  const tablePlaceholders = tables.map(() => '?').join(', ')
  const mapTablePlaceholders = mapTables.map(() => '?').join(', ')
  const [indexRows] = await connection.execute<UniqueIndexRow[]>(scope === 'all' ? `
    SELECT TABLE_NAME AS table_name, INDEX_NAME AS index_name,
           COLUMN_NAME AS column_name, SEQ_IN_INDEX AS sequence
      FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND NON_UNIQUE = 0
     ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX
  ` : `
    SELECT TABLE_NAME AS table_name, INDEX_NAME AS index_name,
           COLUMN_NAME AS column_name, SEQ_IN_INDEX AS sequence
      FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND NON_UNIQUE = 0
       AND TABLE_NAME IN (${tablePlaceholders})
     ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX
  `, tables)
  const [mapRows] = await connection.execute<ImportMapRow[]>(scope === 'all' ? `
    SELECT table_name, external_id, internal_id, record_key_json
      FROM corpus_import_map
  ` : `
    SELECT table_name, external_id, internal_id, record_key_json
      FROM corpus_import_map
     WHERE table_name IN (${mapTablePlaceholders})
  `, scope === 'all' ? [] : mapTables)

  const collectionByTable = new Map(
    Object.entries(tableSpecs).map(([collection, spec]) =>
      [spec.table, collection as CollectionName]),
  )
  const indexGroups = new Map<string, Map<string, UniqueIndex>>()
  for (const row of indexRows) {
    if (!collectionByTable.has(row.table_name)) continue
    if (!row.column_name) {
      throw new Error(`El índice único ${row.index_name} contiene una columna no soportada.`)
    }
    const tableIndexes = indexGroups.get(row.table_name) ?? new Map<string, UniqueIndex>()
    const index = tableIndexes.get(row.index_name) ?? { name: row.index_name, columns: [] }
    index.columns[row.sequence - 1] = row.column_name
    tableIndexes.set(row.index_name, index)
    indexGroups.set(row.table_name, tableIndexes)
  }

  const identities = new Map<string, Identity>()
  for (const row of mapRows) {
    identities.set(mappedKey(row.table_name, row.external_id), {
      key: parseIdentityKey(row.record_key_json),
      internalId: row.internal_id,
      plannedNew: false,
    })
  }
  if (scope === 'candidatos') {
    await addPartyReferenceAliases(connection, data, identities)
  }

  let uniqueConstraintsChecked = 0
  const uniqueConflicts: UniqueConflict[] = []
  for (const collection of collections) {
    const spec = tableSpecs[collection]
    const indexes = [...(indexGroups.get(spec.table)?.values() ?? [])]
    for (const item of data[collection]) {
      const externalId = String(item.externalId)
      const identityKey = mappedKey(spec.table, externalId)
      let identity = identities.get(identityKey)
      const row = buildRow(collection, item, identities)

      for (const index of indexes) {
        const values = index.columns.map((column) => row[column])
        if (values.some((value) => value === undefined || value === null)) continue
        const whereClause = index.columns
          .map((column) => `${quoteIdentifier(column)} = ?`)
          .join(' AND ')
        const primaryColumns = spec.primary.map(quoteIdentifier).join(', ')
        const [matches] = await connection.execute<RowDataPacket[]>(
          `SELECT ${primaryColumns} FROM ${quoteIdentifier(spec.table)} WHERE ${whereClause} LIMIT 2`,
          values.map(sqlValue),
        )
        uniqueConstraintsChecked += 1
        const existing = matches[0]
        if (!existing) continue
        if (isSameMappedRow(existing, identity, collection)) continue

        const existingKey = primaryKeyFromRow(existing, collection)
        if (!identity && isSafeNaturalReuse(collection, index, item, existingKey)) {
          identity = identityFromExistingRow(existing, collection)
          identities.set(identityKey, identity)
          continue
        }

        uniqueConflicts.push({
          collection,
          table: spec.table,
          index: index.name,
          columns: index.columns,
          externalId,
          existingKey,
        })
      }

      if (!identities.has(identityKey)) {
        identities.set(identityKey, { key: {}, internalId: null, plannedNew: true })
      }
    }
  }

  return { uniqueConstraintsChecked, uniqueConflicts }
}
