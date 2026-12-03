import assert from 'node:assert/strict'
import { readFile, realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mysql from 'mysql2/promise'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = resolve(scriptDirectory, '../..')
const htdocsRoot = resolve('C:\\xampp\\htdocs')
const databaseName = 'prisma_electoral_bd'
const schemaPath = resolve(repositoryRoot, 'database/schema.sql')
const strictSqlMode = 'STRICT_ALL_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'

dotenv.config({ path: resolve(repositoryRoot, 'backend/.env') })

const expected = {
  tables: 19,
  foreignKeys: 24,
  uniqueIndexes: 10,
  checkConstraints: 2,
  requiredColumnsWithoutDefault: 3,
  verificationColumns: 1,
}

function inspectSql(sql) {
  assert.match(sql, /^\s*DROP\s+DATABASE\s+IF\s+EXISTS\s+`?prisma_electoral_bd`?\s*;/i)
  assert.match(sql, /CREATE\s+DATABASE\s+prisma_electoral_bd/i)
  assert.match(sql, /DEFAULT\s+CHARACTER\s+SET\s+utf8mb4/i)
  assert.match(sql, /INSERT\s+INTO\s+distritos_electorales\s*\(distrito_id,\s*nombre\)\s*VALUES\s*\(1,\s*'Nivel Nacional'\)/i)
  assert.match(sql, /^\s*periodo\s+VARCHAR\(20\)\s+NOT NULL\s*,/im)
  assert.match(sql, /^\s*distrito_id\s+INT\s+UNSIGNED\s+NOT NULL\s*,/im)
  assert.match(sql, /^\s*numero_lista\s+SMALLINT\s+UNSIGNED\s+NOT NULL\s*,/im)
  assert.match(sql, /CONSTRAINT\s+ck_ideologia_orden\s+CHECK\s*\(\s*orden\s+BETWEEN\s+1\s+AND\s+4\s*\)/i)
  assert.match(sql, /^\s*verificacion\s+ENUM\('AUTOMATICA','HUMANA'\)\s+NULL\s*,/im)
  assert.match(
    sql,
    /CONSTRAINT\s+ck_lista_cargo\s+CHECK\s*\(\s*\(cargo\s+IN\s*\('PRESIDENTE','VICEPRESIDENTE_1','VICEPRESIDENTE_2'\)\s+AND\s+numero_lista\s*=\s*0\)\s+OR\s+\(cargo\s+IN\s*\('SENADOR','DIPUTADO','PARLAMENTARIO_ANDINO'\)\s+AND\s+numero_lista\s*>=\s*1\)\s*\)/i,
  )

  const tables = [...sql.matchAll(/\bCREATE\s+TABLE\s+([a-z_][a-z0-9_]*)\s*\(/gi)]
  const foreignKeys = [...sql.matchAll(/\bFOREIGN\s+KEY\s*\(/gi)]
  const uniqueIndexes = [...sql.matchAll(/\bUNIQUE\s+KEY\s+[a-z_][a-z0-9_]*\s*\(/gi)]
  const checkConstraints = [...sql.matchAll(/\bCONSTRAINT\s+[a-z_][a-z0-9_]*\s+CHECK\s*\(/gi)]

  assert.equal(tables.length, expected.tables, 'Cantidad de tablas en el SQL')
  assert.equal(foreignKeys.length, expected.foreignKeys, 'Cantidad de claves foráneas en el SQL')
  assert.equal(uniqueIndexes.length, expected.uniqueIndexes, 'Cantidad de índices UNIQUE en el SQL')
  assert.equal(checkConstraints.length, expected.checkConstraints, 'Cantidad de restricciones CHECK en el SQL')
  assert.match(sql, /UNIQUE\s+KEY\s+uq_posicion\s*\(partido_id,\s*cargo,\s*distrito_id,\s*numero_lista\)/i)

  return {
    tables: tables.length,
    foreignKeys: foreignKeys.length,
    uniqueIndexes: uniqueIndexes.length,
    checkConstraints: checkConstraints.length,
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
  return caughtError
}

async function assertRejected(connection, insertSql, values, expectedErrno, expectedCode, expectedConstraint) {
  let caughtError
  try {
    await connection.execute(insertSql, values)
  } catch (error) {
    caughtError = error
  }

  assert.ok(caughtError, 'La inserción inválida debía rechazarse')
  assert.equal(caughtError.errno, expectedErrno)
  if (expectedCode) assert.equal(caughtError.code, expectedCode)
  if (expectedErrno === 4025) assert.equal(caughtError.sqlState, '23000')
  if (expectedConstraint) assert.match(caughtError.message, new RegExp(expectedConstraint, 'i'))
  return caughtError
}

async function validateConstraints(connection) {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`
  const checks = []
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
    let caughtError = await assertDuplicatePosition(
      connection,
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'PRESIDENTE', 1, 0)`,
      [candidateB, partyId],
    )
    checks.push({
      name: 'segundo presidente en la misma posición',
      sql: `INSERT INTO postulaciones (candidato_id, partido_id, cargo, distrito_id, numero_lista) VALUES (?, ?, 'PRESIDENTE', 1, 0)`,
      errno: caughtError.errno,
    })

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
    caughtError = await assertDuplicatePosition(
      connection,
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'DIPUTADO', ?, 1)`,
      [candidateC, partyId, districtId],
    )
    checks.push({
      name: 'diputado repetido en la misma posición',
      sql: `INSERT INTO postulaciones (candidato_id, partido_id, cargo, distrito_id, numero_lista) VALUES (?, ?, 'DIPUTADO', ?, 1)`,
      errno: caughtError.errno,
    })

    caughtError = await assertRejected(
      connection,
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'PRESIDENTE', 1, 1)`,
      [candidateB, partyId],
      4025,
      null,
      'ck_lista_cargo',
    )
    checks.push({
      name: 'presidente con numero_lista 1',
      sql: `INSERT INTO postulaciones (candidato_id, partido_id, cargo, distrito_id, numero_lista) VALUES (?, ?, 'PRESIDENTE', 1, 1)`,
      errno: caughtError.errno,
    })
    caughtError = await assertRejected(
      connection,
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id, numero_lista)
       VALUES (?, ?, 'SENADOR', 1, 0)`,
      [candidateB, partyId],
      4025,
      null,
      'ck_lista_cargo',
    )
    checks.push({
      name: 'senador con numero_lista 0',
      sql: `INSERT INTO postulaciones (candidato_id, partido_id, cargo, distrito_id, numero_lista) VALUES (?, ?, 'SENADOR', 1, 0)`,
      errno: caughtError.errno,
    })
    caughtError = await assertRejected(
      connection,
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, distrito_id)
       VALUES (?, ?, 'DIPUTADO', 1)`,
      [candidateB, partyId],
      1364,
      null,
    )
    checks.push({
      name: 'postulación sin numero_lista',
      sql: `INSERT INTO postulaciones (candidato_id, partido_id, cargo, distrito_id) VALUES (?, ?, 'DIPUTADO', 1)`,
      errno: caughtError.errno,
    })
    caughtError = await assertRejected(
      connection,
      `INSERT INTO postulaciones
        (candidato_id, partido_id, cargo, numero_lista)
       VALUES (?, ?, 'DIPUTADO', 1)`,
      [candidateB, partyId],
      1364,
    )
    checks.push({
      name: 'postulación sin distrito_id',
      sql: `INSERT INTO postulaciones (candidato_id, partido_id, cargo, numero_lista) VALUES (?, ?, 'DIPUTADO', 1)`,
      errno: caughtError.errno,
    })

    caughtError = await assertRejected(
      connection,
      'INSERT INTO planes_gobierno (partido_id, url_pdf) VALUES (?, ?)',
      [partyId, `https://example.test/plan-${suffix}.pdf`],
      1364,
    )
    checks.push({
      name: 'plan sin periodo',
      sql: 'INSERT INTO planes_gobierno (partido_id, url_pdf) VALUES (?, ?)',
      errno: caughtError.errno,
    })
    const [planResult] = await connection.execute(
      'INSERT INTO planes_gobierno (partido_id, periodo, url_pdf) VALUES (?, ?, ?)',
      [partyId, `SCHEMA${suffix.slice(-10)}`, `https://example.test/plan-${suffix}.pdf`],
    )
    caughtError = await assertRejected(
      connection,
      `INSERT INTO propuestas (plan_id, titulo_corto, resumen_conciso, pagina_pdf_inicio)
       VALUES (?, 'Propuesta de prueba', 'Resumen de prueba', 1)`,
      [planResult.insertId],
      1364,
    )
    checks.push({
      name: 'propuesta sin cita_textual',
      sql: `INSERT INTO propuestas (plan_id, titulo_corto, resumen_conciso, pagina_pdf_inicio) VALUES (?, 'Propuesta de prueba', 'Resumen de prueba', 1)`,
      errno: caughtError.errno,
    })

    await connection.execute(
      `INSERT INTO partido_ideologia (partido_id, orden, etiqueta)
       VALUES (?, 1, 'Etiqueta ficticia 1'),
              (?, 2, 'Etiqueta ficticia 2'),
              (?, 3, 'Etiqueta ficticia 3'),
              (?, 4, 'Etiqueta ficticia 4')`,
      [partyId, partyId, partyId, partyId],
    )
    caughtError = await assertRejected(
      connection,
      `INSERT INTO partido_ideologia (partido_id, orden, etiqueta)
       VALUES (?, 5, 'Etiqueta ficticia 5')`,
      [partyId],
      4025,
      null,
      'ck_ideologia_orden',
    )
    checks.push({
      name: 'quinta etiqueta ideológica',
      sql: `INSERT INTO partido_ideologia (partido_id, orden, etiqueta) VALUES (?, 5, 'Etiqueta ficticia 5')`,
      errno: caughtError.errno,
    })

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
    checks.push({
      name: 'borrado de candidato elimina postulaciones por CASCADE',
      sql: 'DELETE FROM candidatos WHERE candidato_id = ?',
      remainingPostulations: Number(cascadeRows[0].remaining),
    })
    return checks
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
  const [checkRows] = await connection.execute(
    `SELECT COUNT(*) AS count
       FROM information_schema.table_constraints
      WHERE constraint_schema = ? AND constraint_type = 'CHECK'`,
    [databaseName],
  )
  const [requiredColumnRows] = await connection.execute(
    `SELECT table_name, column_name, is_nullable, column_default
       FROM information_schema.columns
      WHERE table_schema = ? AND (
        (table_name = 'planes_gobierno' AND column_name = 'periodo') OR
        (table_name = 'postulaciones' AND column_name IN ('distrito_id', 'numero_lista'))
      )`,
    [databaseName],
  )
  assert.equal(requiredColumnRows.length, expected.requiredColumnsWithoutDefault)
  assert.ok(
    requiredColumnRows.every((row) => row.is_nullable === 'NO' && row.column_default === null),
    'periodo, distrito_id y numero_lista deben ser NOT NULL y carecer de DEFAULT',
  )
  const [verificationColumnRows] = await connection.execute(
    `SELECT column_type, is_nullable
       FROM information_schema.columns
      WHERE table_schema = ? AND table_name = 'propuestas'
        AND column_name = 'verificacion'`,
    [databaseName],
  )
  assert.equal(verificationColumnRows.length, 1, 'Debe existir propuestas.verificacion')
  assert.equal(
    String(verificationColumnRows[0].column_type).toLowerCase(),
    "enum('automatica','humana')",
    'propuestas.verificacion debe ser ENUM(AUTOMATICA,HUMANA)',
  )
  assert.equal(verificationColumnRows[0].is_nullable, 'YES')

  const actual = {
    tables: Number(tableRows[0].count),
    foreignKeys: Number(foreignKeyRows[0].count),
    uniqueIndexes: Number(uniqueRows[0].count),
    checkConstraints: Number(checkRows[0].count),
    requiredColumnsWithoutDefault: requiredColumnRows.length,
    verificationColumns: verificationColumnRows.length,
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

  const constraintChecks = await validateConstraints(connection)
  return { ...actual, constraintChecks }
}

const sql = await readFile(schemaPath, 'utf8')
const sqlCounts = inspectSql(sql)
const args = process.argv.slice(2)

if (args.includes('--check-only')) {
  console.log(
    `Validación estática OK: ${sqlCounts.tables} tablas, ${sqlCounts.foreignKeys} claves foráneas, ${sqlCounts.uniqueIndexes} índices UNIQUE y ${sqlCounts.checkConstraints} restricciones CHECK; verificacion nullable y periodo, distrito_id y numero_lista sin DEFAULT.`,
  )
  process.exit(0)
}

async function initializeStrictMode(connection) {
  await connection.query(`SET SESSION sql_mode = '${strictSqlMode}'`)
  const [rows] = await connection.query('SELECT @@SESSION.sql_mode AS session_mode')
  assert.equal(rows[0].session_mode, strictSqlMode, 'La conexión debe usar el sql_mode estricto requerido')
}

if (args.length === 1 && args[0] === '--migrate-verificacion') {
  const configuredDatabase = process.env.DB_NAME || databaseName
  assert.equal(configuredDatabase, databaseName, 'DB_NAME debe ser prisma_electoral_bd.')
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: databaseName,
    connectTimeout: 10_000,
  })
  try {
    await initializeStrictMode(connection)
    const [columns] = await connection.execute(
      `SELECT column_type, is_nullable
         FROM information_schema.columns
        WHERE table_schema = ? AND table_name = 'propuestas'
          AND column_name = 'verificacion'`,
      [databaseName],
    )
    let columnAdded = false
    if (columns.length === 0) {
      await connection.query(
        "ALTER TABLE propuestas ADD COLUMN verificacion ENUM('AUTOMATICA','HUMANA') NULL AFTER verificada",
      )
      columnAdded = true
    } else {
      assert.equal(
        String(columns[0].column_type).toLowerCase(),
        "enum('automatica','humana')",
        'propuestas.verificacion ya existe con un tipo distinto; no se modificó.',
      )
      assert.equal(columns[0].is_nullable, 'YES')
    }
    const actual = await validateDatabase(connection)
    console.log(JSON.stringify({
      status: columnAdded ? 'VERIFICATION_COLUMN_ADDED' : 'VERIFICATION_COLUMN_ALREADY_PRESENT',
      database: databaseName,
      columnAdded,
      destructiveStatementsExecuted: false,
      sessionSqlMode: strictSqlMode,
      ...actual,
    }, null, 2))
  } finally {
    await connection.end()
  }
  process.exit(0)
}

if (args.length === 1 && args[0] === '--check-current') {
  const configuredDatabase = process.env.DB_NAME || databaseName
  assert.equal(configuredDatabase, databaseName, 'DB_NAME debe ser prisma_electoral_bd.')
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: databaseName,
    connectTimeout: 10_000,
  })
  try {
    await initializeStrictMode(connection)
    const actual = await validateDatabase(connection)
    console.log(JSON.stringify({
      status: 'VALIDATED_WITHOUT_SCHEMA_CHANGES',
      database: databaseName,
      sessionSqlMode: strictSqlMode,
      ...actual,
    }, null, 2))
  } finally {
    await connection.end()
  }
  process.exit(0)
}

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
const isWithin = (parent, candidate) => {
  const pathFromParent = relative(parent, candidate)
  return pathFromParent === '' ||
    (pathFromParent !== '..' &&
      !pathFromParent.startsWith(`..${sep}`) &&
      !isAbsolute(pathFromParent))
}
assert.ok(
  !isWithin(repositoryRoot, backupPath),
  'El respaldo debe estar fuera del repositorio.',
)
assert.ok(
  !isWithin(htdocsRoot, backupPath),
  'El respaldo debe estar fuera de C:\\xampp\\htdocs. Usa C:\\respaldos\\prisma.',
)
const backupStat = await stat(backupPath)
assert.ok(backupStat.isFile() && backupStat.size > 0, 'El respaldo debe existir y no estar vacío.')
const resolvedBackupPath = await realpath(backupPath)
assert.ok(
  !isWithin(repositoryRoot, resolvedBackupPath) && !isWithin(htdocsRoot, resolvedBackupPath),
  'La ruta real del respaldo debe estar fuera del repositorio y de C:\\xampp\\htdocs.',
)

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
  await initializeStrictMode(connection)
  await connection.query(sql)
  const actual = await validateDatabase(connection)
  console.log(JSON.stringify({
    status: 'SCHEMA_APPLIED_AND_VALIDATED',
    database: databaseName,
    sessionSqlMode: strictSqlMode,
    ...actual,
  }, null, 2))
} finally {
  await connection.end()
}
