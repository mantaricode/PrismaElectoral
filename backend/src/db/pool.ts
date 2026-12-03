import mysql from 'mysql2/promise'
import { config, databaseConfigured } from '../config.js'

export const strictSqlMode = 'STRICT_ALL_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'

export const pool = databaseConfigured ? mysql.createPool({
  host: config.DB_HOST,
  port: config.DB_PORT,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  database: config.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  connectTimeout: 10_000,
}) : null

if (pool) {
  pool.pool.on('connection', (connection) => {
    // mysql2 emits this event before handing the new connection to its first caller.
    connection.query(`SET SESSION sql_mode = '${strictSqlMode}'`, (error) => {
      if (!error) return
      connection.destroy()
      console.error(`Failed to initialize strict SQL mode for a MariaDB connection (${error.code ?? 'UNKNOWN'}).`)
    })
  })
}

export async function closePool() {
  if (pool) await pool.end()
}
