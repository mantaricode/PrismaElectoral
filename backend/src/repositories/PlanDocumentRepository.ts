import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import { pool } from '../db/pool.js'
import { getScopedConnection } from '../db/transaction.js'
import { AppError } from '../errors.js'

function executor(): Pool | PoolConnection {
  const scopedConnection = getScopedConnection()
  if (scopedConnection) return scopedConnection
  if (!pool) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'El catálogo no está disponible porque la base de datos no está configurada.')
  return pool
}

export class PlanDocumentRepository {
  async getStoredPdfPath(planId: number) {
    const [rows] = await executor().execute<RowDataPacket[]>(
      'SELECT url_pdf FROM planes_gobierno WHERE plan_id = ? LIMIT 1',
      [planId],
    )
    return rows[0]?.url_pdf as string | undefined
  }
}
