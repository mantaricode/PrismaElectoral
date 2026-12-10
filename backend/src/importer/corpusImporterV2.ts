import type { ExecuteValues } from 'mysql2'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import {
  getPendingCandidates,
  pendingCandidateMessage,
  collectionsForScope,
  type CorpusData,
  type CollectionName,
  type CorpusScope,
  partyExternalRefMatchKey,
  partyNameMatchKey,
} from './v2Schemas.js'
import {
  collectionFiles,
  tableSpecs,
} from './v2Schemas.js'
import {
  inspectExistingUniqueConflicts,
  type UniqueConflictCheck,
} from './uniqueConflictCheck.js'

type ImportCounts = Partial<Record<CollectionName, number>>
type ImportResult = {
  mode: 'dry-run' | 'apply'
  counts: ImportCounts
  total: number
  status: 'SIMULATED' | 'COMPLETED'
}

type IdentityRow = RowDataPacket & {
  internal_id: number | null
  record_key_json: string | Record<string, number>
}
type PartyNameRow = RowDataPacket & {
  partido_id: number
  nombre_oficial: string
}

type ConnectionProvider = {
  getConnection(): Promise<PoolConnection>
}
type MapKey = number | string

const NATIONAL_DISTRICT_EXTERNAL_ID = 'distrito:nivel-nacional'
const NATIONAL_DISTRICT_NAME = 'Nivel Nacional'

function emptyCounts(scope: CorpusScope): ImportCounts {
  return Object.fromEntries(collectionsForScope(scope).map((name) => [name, 0]))
}

function quoteIdentifier(identifier: string) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(identifier)) {
    throw new Error(`Identificador SQL no permitido: ${identifier}`)
  }
  return `\`${identifier}\``
}

function parseRecordKey(value: IdentityRow['record_key_json']): Record<string, number | string> {
  const parsed = typeof value === 'string' ? JSON.parse(value) as unknown : value
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El mapa de importación contiene una clave interna inválida.')
  }
  const entries = Object.entries(parsed)
  if (entries.length === 0 || entries.some(([, id]) =>
    !((typeof id === 'number' && Number.isInteger(id)) || typeof id === 'string')
  )) {
    throw new Error('El mapa de importación contiene una clave interna inválida.')
  }
  return parsed as Record<string, number | string>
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

function keyValue(value: unknown, collection: CollectionName, externalId: string): MapKey {
  if (typeof value === 'number' && Number.isInteger(value)) return value
  if (typeof value === 'string') return value
  throw new Error(`La clave interna de ${collection}[externalId=${externalId}] no es válida.`)
}

function buildRow(
  connection: PoolConnection,
  collection: CollectionName,
  item: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const spec = tableSpecs[collection]
  return (async () => {
    const row: Record<string, unknown> = {}
    for (const [field, column] of Object.entries(spec.columns)) {
      if (collection === 'candidatos' && field === 'dni') {
        row[column] = null
        continue
      }
      const references = spec.references ?? {}
      if (Object.hasOwn(references, field)) {
        const externalRef = item[field]
        if (externalRef === null || externalRef === undefined) {
          row[column] = null
          continue
        }
        if (typeof externalRef !== 'string') {
          throw new Error(`${collectionFiles[collection]}[externalId=${String(item.externalId)}].${field}: la referencia debe ser un identificador externo.`)
        }
        const target = references[field]!
        const [matches] = await connection.execute<RowDataPacket[]>(
          `SELECT internal_id FROM corpus_import_map WHERE table_name = ? AND external_id = ?`,
          [tableSpecs[target].table, externalRef],
        )
        let internalId = matches[0]?.internal_id
        if (typeof internalId !== 'number' && target === 'partidos') {
          internalId = await resolvePartyReferenceByName(connection, externalRef)
        }
        if (typeof internalId !== 'number') {
          throw new Error(
            `${collectionFiles[collection]}[externalId=${String(item.externalId)}].${field}: no se encontró el identificador interno de ${String(externalRef)}.`,
          )
        }
        row[column] = internalId
      } else {
        row[column] = item[field] === undefined ? null : item[field]
      }
    }
    return row
  })()
}

async function findIdentity(
  connection: PoolConnection,
  collection: CollectionName,
  externalId: string,
) {
  const [rows] = await connection.execute<IdentityRow[]>(
    `SELECT internal_id, record_key_json
       FROM corpus_import_map
      WHERE table_name = ? AND external_id = ?`,
    [tableSpecs[collection].table, externalId],
  )
  return rows[0]
}

async function storeIdentity(
  connection: PoolConnection,
  collection: CollectionName,
  externalId: string,
  internalId: number | null,
  key: Record<string, number | string>,
) {
  await connection.execute(
    `INSERT INTO corpus_import_map (table_name, external_id, internal_id, record_key_json)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       internal_id = VALUES(internal_id),
       record_key_json = VALUES(record_key_json)`,
    [tableSpecs[collection].table, externalId, internalId, JSON.stringify(key)],
  )
}

async function resolvePartyReferenceByName(
  connection: PoolConnection,
  externalId: string,
) {
  const [rows] = await connection.execute<PartyNameRow[]>(
    `SELECT partido_id, nombre_oficial FROM partidos`,
  )
  const expectedKey = partyExternalRefMatchKey(externalId)
  const matches = rows.filter((row) =>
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
  await storeIdentity(
    connection,
    'partidos',
    externalId,
    partyId,
    { partido_id: partyId },
  )
  return partyId
}

async function ensureNationalDistrict(
  connection: PoolConnection,
  requireExistingMapping = false,
) {
  if (requireExistingMapping) {
    const identity = await findIdentity(
      connection,
      'distritos_electorales',
      NATIONAL_DISTRICT_EXTERNAL_ID,
    )
    if (!identity) {
      throw new Error('No existe el mapeo requerido de distrito:nivel-nacional en corpus_import_map.')
    }
    const key = parseRecordKey(identity.record_key_json)
    const districtId = identity.internal_id ?? key.distrito_id
    if (Number(districtId) !== 1 || Number(key.distrito_id) !== 1) {
      throw new Error('El mapeo distrito:nivel-nacional no apunta a distrito_id=1.')
    }
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT distrito_id, nombre FROM distritos_electorales WHERE distrito_id = ?`,
      [1],
    )
    if (Number(rows[0]?.distrito_id) !== 1 || rows[0]?.nombre !== NATIONAL_DISTRICT_NAME) {
      throw new Error('distrito_id=1 debe existir con el nombre Nivel Nacional.')
    }
    return
  }

  const [rows] = await connection.execute<RowDataPacket[]>(
    `SELECT distrito_id FROM distritos_electorales WHERE nombre = ?`,
    [NATIONAL_DISTRICT_NAME],
  )
  const districtId = rows[0]?.distrito_id
  if (districtId !== 1) {
    throw new Error('No existe el distrito obligatorio Nivel Nacional con distrito_id=1. Ejecuta primero database/schema.sql.')
  }
  await storeIdentity(
    connection,
    'distritos_electorales',
    NATIONAL_DISTRICT_EXTERNAL_ID,
    1,
    { distrito_id: 1 },
  )
}

async function upsertRecord(
  connection: PoolConnection,
  collection: CollectionName,
  item: Record<string, unknown>,
) {
  const spec = tableSpecs[collection]
  const row = await buildRow(connection, collection, item)
  const identity = await findIdentity(connection, collection, String(item.externalId))

  if (identity) {
    const key = parseRecordKey(identity.record_key_json)
    const columns = Object.keys(row)
    if (columns.length > 0) {
      const setClause = columns.map((column) => `${quoteIdentifier(column)} = ?`).join(', ')
      const whereClause = spec.primary.map((column) => `${quoteIdentifier(column)} = ?`).join(' AND ')
      const whereValues = spec.primary.map((column) => key[column])
      if (whereValues.some((value) => value === undefined)) {
        throw new Error(`La clave interna de ${collection}[externalId=${String(item.externalId)}] está incompleta.`)
      }
      await connection.execute(
        `UPDATE ${quoteIdentifier(spec.table)} SET ${setClause} WHERE ${whereClause}`,
        [...columns.map((column) => sqlValue(row[column])), ...whereValues.map((value) => sqlValue(value))],
      )
    }
    const updatedKey = Object.fromEntries(spec.primary.map((column) => [
      column,
      keyValue(row[column] ?? key[column], collection, String(item.externalId)),
    ]))
    const internalId = spec.autoIncrement ? Number(key[spec.autoIncrement]) : null
    await storeIdentity(connection, collection, String(item.externalId), internalId, updatedKey)
    return
  }

  if (
    collection === 'distritos_electorales' &&
    row.nombre === NATIONAL_DISTRICT_NAME
  ) {
    await ensureNationalDistrict(connection)
    await storeIdentity(connection, collection, String(item.externalId), 1, { distrito_id: 1 })
    return
  }

  if (collection === 'temas') {
    const dimension = row.dimension
    const nombre = row.nombre
    if (typeof dimension !== 'string' || typeof nombre !== 'string') {
      throw new Error(`El tema ${String(item.externalId)} no tiene dimensión y nombre válidos.`)
    }
    const [matches] = await connection.execute<RowDataPacket[]>(
      `SELECT tema_id FROM temas WHERE dimension = ? AND nombre = ? LIMIT 1`,
      [dimension, nombre],
    )
    const temaId = matches[0]?.tema_id
    if (typeof temaId === 'number') {
      await connection.execute(
        'UPDATE `temas` SET `dimension` = ?, `nombre` = ? WHERE `tema_id` = ?',
        [dimension, nombre, temaId],
      )
      await storeIdentity(connection, collection, String(item.externalId), temaId, {
        tema_id: temaId,
      })
      return
    }
  }

  if (collection === 'propuesta_tema') {
    const propuestaId = row.propuesta_id
    const temaId = row.tema_id
    const esPrincipal = row.es_principal
    if (typeof propuestaId !== 'number' || typeof temaId !== 'number' ||
        typeof esPrincipal !== 'boolean') {
      throw new Error(`La relación temática ${String(item.externalId)} tiene referencias inválidas.`)
    }
    const [matches] = await connection.execute<RowDataPacket[]>(
      `SELECT propuesta_id FROM propuesta_tema
        WHERE propuesta_id = ? AND tema_id = ? LIMIT 1`,
      [propuestaId, temaId],
    )
    if (matches.length > 0) {
      await connection.execute(
        'UPDATE `propuesta_tema` SET `es_principal` = ? WHERE `propuesta_id` = ? AND `tema_id` = ?',
        [esPrincipal, propuestaId, temaId],
      )
      await storeIdentity(connection, collection, String(item.externalId), null, {
        propuesta_id: propuestaId,
        tema_id: temaId,
      })
      return
    }
  }

  const columns = Object.keys(row)
  const placeholders = columns.map(() => '?').join(', ')
  const [result] = await connection.execute(
    `INSERT INTO ${quoteIdentifier(spec.table)}
      (${columns.map(quoteIdentifier).join(', ')})
     VALUES (${placeholders})`,
    columns.map((column) => sqlValue(row[column])),
  )

  const key: Record<string, number | string> = {}
  let insertedId: number | null = null
  if (spec.autoIncrement) {
    const newId = Number((result as { insertId?: number }).insertId)
    if (!Number.isInteger(newId) || newId < 1) {
      throw new Error(`MariaDB no devolvió un identificador para ${collection}[externalId=${String(item.externalId)}].`)
    }
    insertedId = newId
    key[spec.autoIncrement] = newId
  } else {
    for (const column of spec.primary) {
      key[column] = keyValue(row[column], collection, String(item.externalId))
    }
  }

  await storeIdentity(connection, collection, String(item.externalId), insertedId, key)
}

export function simulateImport(
  data: CorpusData,
  scope: CorpusScope = 'all',
): ImportResult {
  const counts = emptyCounts(scope)
  for (const collection of collectionsForScope(scope)) counts[collection] = data[collection].length
  return {
    mode: 'dry-run',
    counts,
    total: Object.values(counts).reduce((sum, count) => sum + count, 0),
    status: 'SIMULATED',
  }
}

export class CorpusImporterV2 {
  constructor(private readonly provider: ConnectionProvider) {}

  async dryRun(
    data: CorpusData,
    scope: CorpusScope = 'all',
  ): Promise<ImportResult & UniqueConflictCheck> {
    const connection = await this.provider.getConnection()
    try {
      const uniqueCheck = await inspectExistingUniqueConflicts(connection, data, scope)
      return { ...simulateImport(data, scope), ...uniqueCheck }
    } finally {
      connection.release()
    }
  }

  async apply(
    data: CorpusData,
    scope: CorpusScope = 'all',
  ): Promise<ImportResult> {
    const pendingCandidates = getPendingCandidates(data, scope)
    if (pendingCandidates.length > 0) {
      throw new Error(`BLOQUEO DE SEGURIDAD: ${pendingCandidateMessage(pendingCandidates)}`)
    }

    const connection = await this.provider.getConnection()
    let started = false
    try {
      await connection.beginTransaction()
      started = true
      await connection.execute('SELECT 1 FROM corpus_import_map LIMIT 0')
      await ensureNationalDistrict(connection, scope === 'candidatos')

      const counts = emptyCounts(scope)
      for (const collection of collectionsForScope(scope)) {
        for (const item of data[collection]) {
          await upsertRecord(connection, collection, item)
          counts[collection] = (counts[collection] ?? 0) + 1
        }
      }

      await connection.commit()
      started = false
      return {
        mode: 'apply',
        counts,
        total: Object.values(counts).reduce((sum, count) => sum + count, 0),
        status: 'COMPLETED',
      }
    } catch (error) {
      if (started) await connection.rollback()
      throw error
    } finally {
      connection.release()
    }
  }
}
