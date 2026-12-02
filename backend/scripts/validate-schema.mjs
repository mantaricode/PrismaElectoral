import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { dirname, isAbsolute, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mysql from 'mysql2/promise'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(scriptDirectory, '../..')
const databaseName = 'prisma_electoral_bd'
const schemaPath = resolve(repositoryRoot, 'database/schema.sql')

dotenv.config({ path: resolve(repositoryRoot, 'backend/.env') })

const expected = {
  tables: 19,
  foreignKeys: 24,
  uniqueIndexes: 10,
}

function inspectSql(sql) {
  assert.match(sql, /^\s*DROP\s+DATABASE\s+IF\s+EXISTS\s+`?prisma_electoral_bd`?\s*;/i)
  assert.match(sql, /CREATE\s+DATABASE\s+prisma_electoral_bd/i)
  assert.match(sql, /DEFAULT\s+CHARACTER\s+SET\s+utf8mb4/i)
  assert.match(sql, /INSERT\s+INTO\s+distritos_electorales\s*\(distrito_id,\s*nombre\)\s*VALUES\s*\(1,\s*'Nivel Nacional'\)/i)
  assert.match(sql, /distrito_id\s+INT\s+UNSIGNED\s+NOT\s+NULL\s+DEFAULT\s+1/i)

  const tables = [...sql.matchAll(/\bCREATE\s+TABLE\s+([a-z_][a-z0-9_]*)\s*\(/gi)]
  const foreignKeys = [...sql.matchAll(/\bFOREIGN\s+KEY\s*\(/gi)]
  const uniqueIndexes = [...sql.matchAll(/\bUNIQUE\s+KEY\s+[a-z_][a-z0-9_]*\s*\(/gi)]

  assert.equal(tables.length, expected.tables, 'Cantidad de tablas en el SQL')
  assert.equal(foreignKeys.length, expected.foreignKeys, 'Cantidad de claves foráneas en el SQL')
  assert.equal(uniqueIndexes.length, expected.uniqueIndexes, 'Cantidad de índices UNIQUE en el SQL')
  assert.match(sql, /UNIQUE\s+KEY\s+uq_posicion\s*\(partido_id,\s*cargo,\s*distrito_id,\s*numero_lista\)/i)

  return {
    tables: tables.length,
    foreignKeys: foreignKeys.length,
    uniqueIndexes: uniqueIndexes.length,
  }
}

async function assertDuplicatePosition(connection, insertSql, values) {
  let caughtError
  try {
    await connection.execute(insertSql, values)
  } catch (error) {
    caughtError = error
  }

  assert.ok(caughtError, 'La posición duplicada debía rechazarse')
  assert.equal(caughtError.errno, 1062)
  assert.equal(caughtError.code, 'ER_DUP_ENTRY')
  assert.match(caughtError.message, /uq_posicion/i)
}

async function validateConstraints(connection) {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`
  await connection.beginTransaction()
  try {
    const [partyResult] = await connection.execute(
      'INSERT INTO partidos (nombre_oficial, siglas) VALUES (?, ?)',
      [`__SCHEMA_TEST_PARTY_${suffix}__`, `T${suffix.slice(-8)}`],
    )
    const partyId = partyResult.insertId
    const [candidateResult] = await connection.execute(
      'INSERT INTO candidatos (nombres_completos) VALUES (?), (?), (?)',
      [
        `__SCHEMA_TEST_CANDIDATE_A_${suffix}__`,
        `__SCHEMA_TEST_CANDIDATE_B_${suffix}__`,
        `__SCHEMA_TEST_CANDIDATE_C_${suffix}__`,
      ],
    )
    const candidateA = candidateResult.insertId
    const candidateB = candidateA + 1
    const candidateC = candidateA + 2

    await connection.execute(
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'PRESIDENTE', 1, 0)`,
      [candidateA, partyId],
    )
    await assertDuplicatePosition(
      connection,
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'PRESIDENTE', 1, 0)`,
      [candidateB, partyId],
    )

    const [districtResult] = await connection.execute(
      'INSERT INTO distritos_electorales (nombre) VALUES (?)',
      [`__SCHEMA_TEST_DISTRICT_${suffix}__`],
    )
    const districtId = districtResult.insertId
    await connection.execute(
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'DIPUTADO', ?, 1)`,
      [candidateB, partyId, districtId],
    )
    await assertDuplicatePosition(
      connection,
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'DIPUTADO', ?, 1)`,
      [candidateC, partyId, districtId],
    )

    await connection.execute(
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'VICEPRESIDENTE_1', 1, 0)`,
      [candidateC, partyId],
    )
    await connection.execute('DELETE FROM candidatos WHERE candidato_id = ?', [candidateC])
    const [cascadeRows] = await connection.execute(
      'SELECT COUNT(*) AS remaining FROM postulaciones WHERE candidato_id = ?',
      [candidateC],
    )
    assert.equal(cascadeRows[0].remaining, 0, 'DELETE de candidato debe eliminar postulaciones por CASCADE')
    await connection.rollback()
  } catch (error) {
    await connection.rollback()
    throw error
  }
}

async function validateDatabase(connection) {
  const [tableRows] = await connection.execute(
    `SELECT COUNT(*) AS count
       FROM information_schema.tables
      WHERE table_schema = ? AND table_type = 'BASE TABLE'`,
    [databaseName],
  )
  const [foreignKeyRows] = await connection.execute(
    `SELECT COUNT(*) AS count
       FROM information_schema.key_column_usage
      WHERE table_schema = ? AND referenced_table_name IS NOT NULL`,
    [databaseName],
  )
  const [uniqueRows] = await connection.execute(
    `SELECT COUNT(*) AS count
       FROM (
         SELECT table_name, index_name
           FROM information_schema.statistics
          WHERE table_schema = ? AND non_unique = 0 AND index_name <> 'PRIMARY'
          GROUP BY table_name, index_name
       ) AS unique_indexes`,
    [databaseName],
  )

  const actual = {
    tables: Number(tableRows[0].count),
    foreignKeys: Number(foreignKeyRows[0].count),
    uniqueIndexes: Number(uniqueRows[0].count),
  }
  assert.deepEqual(actual, expected, 'Estructura creada en MariaDB')

  const [positionIndexRows] = await connection.execute(
    `SELECT COUNT(*) AS count
       FROM information_schema.statistics
      WHERE table_schema = ? AND table_name = 'postulaciones'
        AND index_name = 'uq_posicion' AND non_unique = 0`,
    [databaseName],
  )
  assert.ok(Number(positionIndexRows[0].count) > 0, 'Debe existir el índice UNIQUE uq_posicion')

  await validateConstraints(connection)
  return actual
}

const sql = await readFile(schemaPath, 'utf8')
const sqlCounts = inspectSql(sql)

if (process.argv.includes('--check-only')) {
  console.log(`Validación estática OK: ${sqlCounts.tables} tablas, ${sqlCounts.foreignKeys} claves foráneas, ${sqlCounts.uniqueIndexes} índices UNIQUE.`)
  process.exit(0)
}

const args = process.argv.slice(2)
const backupFlag = args.indexOf('--backup-file')
const confirmationFlag = args.indexOf('--confirm-drop')
if (
  !args.includes('--apply') ||
  backupFlag < 0 ||
  !args[backupFlag + 1] ||
  confirmationFlag < 0 ||
  args[confirmationFlag + 1] !== databaseName
) {
  console.error(
    'Modo destructivo bloqueado. Para reconstruir, proporciona --apply, --confirm-drop prisma_electoral_bd y --backup-file <respaldo-fuera-del-repositorio>.',
  )
  process.exit(2)
}

const backupPath = resolve(args[backupFlag + 1])
const rootWithSeparator = `${resolve(repositoryRoot)}${sep}`
assert.ok(
  !backupPath.toLowerCase().startsWith(rootWithSeparator.toLowerCase()),
  'El respaldo debe estar fuera del repositorio.',
)
const backupStat = await stat(backupPath)
assert.ok(backupStat.isFile() && backupStat.size > 0, 'El respaldo debe existir y no estar vacío.')

const configuredDatabase = process.env.DB_NAME || databaseName
assert.equal(configuredDatabase, databaseName, 'DB_NAME debe ser prisma_electoral_bd.')

const connection = await mysql.createConnection({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  multipleStatements: true,
  connectTimeout: 10_000,
})

try {
  await connection.query(sql)
  const actual = await validateDatabase(connection)
  console.log(
    `Validación MariaDB OK: ${actual.tables} tablas, ${actual.foreignKeys} claves foráneas, ${actual.uniqueIndexes} índices UNIQUE; restricciones uq_posicion y CASCADE verificadas.`,
  )
} finally {
  await connection.end()
}
