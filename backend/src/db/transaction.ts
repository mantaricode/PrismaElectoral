import { AsyncLocalStorage } from 'node:async_hooks'
import type { PoolConnection } from 'mysql2/promise'
import { pool } from './pool.js'
import { AppError } from '../errors.js'

const scopedConnection = new AsyncLocalStorage<PoolConnection>()
let savepointId = 0

export function getScopedConnection() {
  return scopedConnection.getStore()
}

export function runWithScopedConnection<T>(connection: PoolConnection, work: () => T): T {
  return scopedConnection.run(connection, work)
}

async function withSavepoint<T>(connection: PoolConnection, work: (connection: PoolConnection) => Promise<T>) {
  const savepoint = `rollback_test_${++savepointId}`
  await connection.query(`SAVEPOINT ${savepoint}`)
  try {
    const result = await work(connection)
    await connection.query(`RELEASE SAVEPOINT ${savepoint}`)
    return result
  } catch (error) {
    try {
      await connection.query(`ROLLBACK TO SAVEPOINT ${savepoint}`)
      await connection.query(`RELEASE SAVEPOINT ${savepoint}`)
    } catch (rollbackError) {
      console.error('Scoped transaction rollback failed:', rollbackError)
      throw new AppError(500, 'TRANSACTION_ROLLBACK_FAILED', 'No se pudo revertir la operación transaccional.')
    }
    throw error
  }
}

export async function withTransaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const currentConnection = getScopedConnection()
  if (currentConnection) return withSavepoint(currentConnection, work)

  if (!pool) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'La base de datos no está configurada.')

  const connection = await pool.getConnection()
  let transactionStarted = false
  try {
    await connection.beginTransaction()
    transactionStarted = true
    const result = await work(connection)
    await connection.commit()
    transactionStarted = false
    return result
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback()
      } catch (rollbackError) {
        console.error('Database transaction rollback failed:', rollbackError)
      }
    }
    throw error
  } finally {
    connection.release()
  }
}

export async function withRollbackTransaction<T>(
  work: (connection: PoolConnection) => Promise<T>,
): Promise<T> {
  if (!pool) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'La base de datos no está configurada.')

  const connection = await pool.getConnection()
  let transactionStarted = false
  try {
    await connection.beginTransaction()
    transactionStarted = true
    return await runWithScopedConnection(connection, () => work(connection))
  } finally {
    try {
      if (transactionStarted) await connection.rollback()
    } finally {
      connection.release()
    }
  }
}
