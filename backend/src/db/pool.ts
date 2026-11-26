import mysql from 'mysql2/promise'
import { config, databaseConfigured } from '../config.js'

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

export async function closePool() {
  if (pool) await pool.end()
}
