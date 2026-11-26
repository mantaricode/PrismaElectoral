import type { PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise'
import { pool } from '../db/pool.js'
import { getScopedConnection } from '../db/transaction.js'
import { AppError } from '../errors.js'
import type { CrudResourceDefinition } from './CrudResourceRegistry.js'

type Key = Record<string, number>
type SqlValue = string | number | boolean | null
type Data = Record<string, SqlValue | undefined>

function dataEntries(data: Data): [string, SqlValue][] {
  return Object.entries(data).filter((entry): entry is [string, SqlValue] => entry[1] !== undefined)
}

function quoteIdentifier(identifier: string) {
  return `\`${identifier}\``
}

function whereForKeys(keys: readonly { column: string }[]) {
  return keys.map(({ column }) => `${quoteIdentifier(column)} = ?`).join(' AND ')
}

function keyValues(resource: CrudResourceDefinition, key: Key) {
  return resource.keys.map(({ column }) => {
    const value = key[column]
    if (value === undefined) throw new AppError(400, 'INVALID_RESOURCE_KEY', 'El identificador del recurso no es válido.')
    return value
  })
}

export class CrudRepository {
  async list(resource: CrudResourceDefinition, limit: number, offset: number) {
    const executor = getScopedConnection() ?? pool
    if (!executor) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'La base de datos no está configurada.')
    const keyOrder = resource.keys.map(({ column }) => quoteIdentifier(column)).join(', ')
    const [countRows] = await executor.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM ${quoteIdentifier(resource.table)}`,
    )
    const [rows] = await executor.execute<RowDataPacket[]>(
      `SELECT * FROM ${quoteIdentifier(resource.table)} ORDER BY ${keyOrder} LIMIT ? OFFSET ?`,
      [limit, offset],
    )
    return { data: rows, total: Number(countRows[0]?.total ?? 0), limit, offset }
  }

  async findByKey(
    executor: Pick<PoolConnection, 'execute'>,
    resource: CrudResourceDefinition,
    key: Key,
    lock = false,
  ) {
    const suffix = lock ? ' FOR UPDATE' : ''
    const [rows] = await executor.execute<RowDataPacket[]>(
      `SELECT * FROM ${quoteIdentifier(resource.table)} WHERE ${whereForKeys(resource.keys)} LIMIT 1${suffix}`,
      keyValues(resource, key),
    )
    return rows[0] ?? null
  }

  async find(resource: CrudResourceDefinition, key: Key) {
    const executor = getScopedConnection() ?? pool
    if (!executor) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'La base de datos no está configurada.')
    return this.findByKey(executor, resource, key)
  }

  async assertRelations(
    connection: PoolConnection,
    resource: CrudResourceDefinition,
    data: Data,
  ) {
    for (const [column, table] of Object.entries(resource.relations)) {
      const id = data[column]
      if (id === undefined || id === null) continue
      const [rows] = await connection.execute<RowDataPacket[]>(
        `SELECT id FROM ${quoteIdentifier(table)} WHERE id = ? FOR UPDATE`,
        [id],
      )
      if (!rows.length) {
        throw new AppError(409, 'RELATED_RESOURCE_NOT_FOUND', 'Una de las entidades relacionadas no existe.')
      }
    }
  }

  async insert(
    connection: PoolConnection,
    resource: CrudResourceDefinition,
    data: Data,
  ) {
    const entries = dataEntries(data)
    const columns = entries.map(([column]) => quoteIdentifier(column)).join(', ')
    const placeholders = entries.map(() => '?').join(', ')
    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO ${quoteIdentifier(resource.table)} (${columns}) VALUES (${placeholders})`,
      entries.map(([, value]) => value),
    )
    const key: Key = {}
    for (const { column } of resource.keys) {
      key[column] = column === 'id' ? result.insertId : Number(data[column])
    }
    return this.findByKey(connection, resource, key, true)
  }

  async update(
    connection: PoolConnection,
    resource: CrudResourceDefinition,
    key: Key,
    data: Data,
  ) {
    const entries = dataEntries(data)
    const assignments = entries.map(([column]) => `${quoteIdentifier(column)} = ?`).join(', ')
    const nextKey: Key = {}
    for (const { column } of resource.keys) {
      nextKey[column] = Object.prototype.hasOwnProperty.call(data, column)
        ? Number(data[column])
        : key[column]!
    }
    await connection.execute<ResultSetHeader>(
      `UPDATE ${quoteIdentifier(resource.table)} SET ${assignments} WHERE ${whereForKeys(resource.keys)}`,
      [...entries.map(([, value]) => value), ...keyValues(resource, key)],
    )
    return this.findByKey(connection, resource, nextKey, true)
  }

  async softDelete(connection: PoolConnection, resource: CrudResourceDefinition, key: Key) {
    const column = resource.softDeleteColumn!
    await connection.execute<ResultSetHeader>(
      `UPDATE ${quoteIdentifier(resource.table)} SET ${quoteIdentifier(column)} = 0 WHERE ${whereForKeys(resource.keys)}`,
      keyValues(resource, key),
    )
  }

  async delete(connection: PoolConnection, resource: CrudResourceDefinition, key: Key) {
    await connection.execute<ResultSetHeader>(
      `DELETE FROM ${quoteIdentifier(resource.table)} WHERE ${whereForKeys(resource.keys)}`,
      keyValues(resource, key),
    )
  }
}
