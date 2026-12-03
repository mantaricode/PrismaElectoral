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
const importMapSchemaPath = resolve(repositoryRoot, 'database/corpus_import_map.sql')
const strictSqlMode = 'STRICT_ALL_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'

dotenv.config({ path: resolve(repositoryRoot, 'backend/.env') })

const businessTables = [
  'fuentes',
  'partidos',
  'partido_ideologia',
  'partido_directivos',
  'partido_fuente',
  'temas',
  'planes_gobierno',
  'propuestas',
  'propuesta_tema',
  'propuesta_acciones',
  'propuesta_indicadores',
  'distritos_electorales',
  'candidatos',
  'postulaciones',
  'candidato_hoja_vida',
  'candidato_trayectoria',
  'candidato_declaraciones',
  'casos_vinculados',
  'videos_cobertura',
]
const technicalTable = 'corpus_import_map'
const businessUniqueIndexes = [
  ['fuentes', 'uq_fuente_nombre', 'nombre'],
  ['partidos', 'uq_partido_nombre', 'nombre_oficial'],
  ['partidos', 'uq_partido_siglas', 'siglas'],
  ['temas', 'uq_tema', 'dimension,nombre'],
  ['planes_gobierno', 'uq_plan_partido', 'partido_id,periodo'],
  ['propuesta_acciones', 'uq_accion_orden', 'propuesta_id,orden'],
  ['distritos_electorales', 'uq_distrito', 'nombre'],
  ['candidatos', 'uq_candidato_dni', 'dni'],
  ['postulaciones', 'uq_posicion', 'partido_id,cargo,distrito_id,numero_lista'],
  ['videos_cobertura', 'uq_video', 'candidato_id,youtube_id'],
]
const businessChecks = [
  ['partido_ideologia', 'ck_ideologia_orden'],
  ['postulaciones', 'ck_lista_cargo'],
]
const technicalUniqueIndex = [
  [technicalTable, 'uq_corpus_import_map_table_external', 'table_name,external_id'],
]
const technicalChecks = [
  [technicalTable, 'record_key_json'],
]
const requiredColumnsWithoutDefault = [
  'planes_gobierno.periodo',
  'postulaciones.distrito_id',
  'postulaciones.numero_lista',
]
const verificationColumn = 'propuestas.verificacion'

function sorted(values) {
  return [...values].sort((left, right) => left.localeCompare(right))
}

function assertSameNames(actual, expectedNames, label) {
  assert.deepEqual(sorted(actual), sorted(expectedNames), `${label}: nombres encontrados`)
}

function parseTableDefinitions(sql) {
  return [...sql.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-z_][a-z0-9_]*)`?\s*\(([\s\S]*?)\)\s*ENGINE=/gi)]
    .map(([, table, body]) => ({ table, body }))
}

function schemaObjectNames(sql, tableDefinitions) {
  const uniqueIndexes = []
  const checks = []
  const foreignKeys = []
  for (const { table, body } of tableDefinitions) {
    for (const [, name, columns] of body.matchAll(/\bUNIQUE\s+KEY\s+`?([a-z_][a-z0-9_]*)`?\s*\(([^)]*)\)/gi)) {
      uniqueIndexes.push([table, name, columns.replace(/`/g, '').replace(/\s+/g, '')])
    }
    for (const [, name] of body.matchAll(/\bCONSTRAINT\s+`?([a-z_][a-z0-9_]*)`?\s+CHECK\s*\(/gi)) {
      checks.push([table, name])
    }
    for (const [, column, referencedTable, referencedColumn] of body.matchAll(
      /\bFOREIGN\s+KEY\s*\(\s*`?([a-z_][a-z0-9_]*)`?\s*\)\s*REFERENCES\s+`?([a-z_][a-z0-9_]*)`?\s*\(\s*`?([a-z_][a-z0-9_]*)`?\s*\)/gi,
    )) {
      foreignKeys.push(`${table}.${column}->${referencedTable}.${referencedColumn}`)
    }
  }
  return { uniqueIndexes, checks, foreignKeys }
}

function inspectSql(sql, importMapSql) {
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

  const businessDefinitions = parseTableDefinitions(sql)
  const businessObjectNames = schemaObjectNames(sql, businessDefinitions)
  const importMapDefinitions = parseTableDefinitions(importMapSql)
  const importMapObjectNames = schemaObjectNames(importMapSql, importMapDefinitions)
  assertSameNames(
    businessDefinitions.map(({ table }) => table),
    businessTables,
    'Tablas de negocio del esquema',
  )
  assertSameNames(
    importMapDefinitions.map(({ table }) => table),
    [technicalTable],
    'Tabla técnica del importador',
  )
  assert.deepEqual(
    sorted(businessObjectNames.uniqueIndexes.map(([table, name, columns]) => `${table}.${name}(${columns})`)),
    sorted(businessUniqueIndexes.map(([table, name, columns]) => `${table}.${name}(${columns})`)),
    'Índices UNIQUE del esquema de negocio',
  )
  assert.deepEqual(
    sorted(businessObjectNames.checks.map(([table, name]) => `${table}.${name}`)),
    sorted(businessChecks.map(([table, name]) => `${table}.${name}`)),
    'Restricciones CHECK del esquema de negocio',
  )
  assert.deepEqual(
    sorted(importMapObjectNames.uniqueIndexes.map(([table, name, columns]) => `${table}.${name}(${columns})`)),
    sorted(technicalUniqueIndex.map(([table, name, columns]) => `${table}.${name}(${columns})`)),
    'Índice UNIQUE de corpus_import_map',
  )
  assert.match(importMapSql, /`record_key_json`\s+JSON\s+NOT NULL/i)
  assert.deepEqual(
    sorted(importMapObjectNames.checks.map(([table, name]) => `${table}.${name}`)),
    [],
    'El CHECK JSON de corpus_import_map lo añade MariaDB para la columna JSON',
  )

  return {
    businessTables: businessDefinitions.length,
    foreignKeys: businessObjectNames.foreignKeys.length,
    businessUniqueIndexes: businessObjectNames.uniqueIndexes.length,
    businessChecks: businessObjectNames.checks.length,
    technicalTables: importMapDefinitions.length,
    technicalUniqueIndexes: importMapObjectNames.uniqueIndexes.length,
    foreignKeyRelations: businessObjectNames.foreignKeys,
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
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = ? AND table_type = 'BASE TABLE'
      ORDER BY table_name`,
    [databaseName],
  )
  const [foreignKeyRows] = await connection.execute(
    `SELECT table_name, column_name, referenced_table_name, referenced_column_name
       FROM information_schema.key_column_usage
      WHERE table_schema = ? AND referenced_table_name IS NOT NULL
      ORDER BY table_name, column_name`,
    [databaseName],
  )
  const [uniqueRows] = await connection.execute(
    `SELECT table_name, index_name,
            GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') AS columns_in_index
       FROM information_schema.statistics
      WHERE table_schema = ? AND non_unique = 0 AND index_name <> 'PRIMARY'
      GROUP BY table_name, index_name
      ORDER BY table_name, index_name`,
    [databaseName],
  )
  const [checkRows] = await connection.execute(
    `SELECT table_name, constraint_name
       FROM information_schema.table_constraints
      WHERE constraint_schema = ? AND constraint_type = 'CHECK'
      ORDER BY table_name, constraint_name`,
    [databaseName],
  )
  const [checkClauseRows] = await connection.execute(
    `SELECT constraint_name, check_clause
       FROM information_schema.check_constraints
      WHERE constraint_schema = ?`,
    [databaseName],
  )
  const [requiredColumnRows] = await connection.execute(
    `SELECT table_name, column_name, is_nullable, column_default
       FROM information_schema.columns
      WHERE table_schema = ? AND (
        (table_name = 'planes_gobierno' AND column_name = 'periodo') OR
        (table_name = 'postulaciones' AND column_name IN ('distrito_id', 'numero_lista'))
      )
      ORDER BY table_name, column_name`,
    [databaseName],
  )
  assertSameNames(
    requiredColumnRows.map((row) => `${row.table_name}.${row.column_name}`),
    requiredColumnsWithoutDefault,
    'Columnas obligatorias sin DEFAULT',
  )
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

  const expectedTableNames = [...businessTables, technicalTable]
  assertSameNames(
    tableRows.map((row) => row.table_name),
    expectedTableNames,
    'Tablas permitidas en MariaDB',
  )
  const expectedUnique = [...businessUniqueIndexes, ...technicalUniqueIndex]
    .map(([table, name, columns]) => `${table}.${name}(${columns})`)
  assertSameNames(
    uniqueRows.map((row) => `${row.table_name}.${row.index_name}(${row.columns_in_index})`),
    expectedUnique,
    'Índices UNIQUE permitidos en MariaDB',
  )
  const expectedChecks = [...businessChecks, ...technicalChecks]
    .map(([table, name]) => `${table}.${name}`)
  assertSameNames(
    checkRows.map((row) => `${row.table_name}.${row.constraint_name}`),
    expectedChecks,
    'Restricciones CHECK permitidas en MariaDB',
  )
  const jsonCheck = checkClauseRows.find((row) => row.constraint_name === 'record_key_json')
  assert.equal(
    String(jsonCheck?.check_clause).replace(/`/g, '').replace(/\s+/g, '').toLowerCase(),
    'json_valid(record_key_json)',
    'corpus_import_map debe validar record_key_json con json_valid',
  )
  assertSameNames(
    foreignKeyRows.map((row) =>
      `${row.table_name}.${row.column_name}->${row.referenced_table_name}.${row.referenced_column_name}`),
    schemaExpectations.foreignKeyRelations,
    'Claves foráneas permitidas en MariaDB',
  )

  const actual = {
    businessTables: businessTables.length,
    technicalTables: 1,
    foreignKeys: foreignKeyRows.length,
    businessUniqueIndexes: businessUniqueIndexes.length,
    technicalUniqueIndexes: technicalUniqueIndex.length,
    businessChecks: businessChecks.length,
    technicalChecks: technicalChecks.length,
    requiredColumnsWithoutDefault: requiredColumnRows.length,
    verificationColumn: {
      exists: verificationColumnRows.length === 1,
      columnType: verificationColumnRows[0].column_type,
      nullable: verificationColumnRows[0].is_nullable === 'YES',
    },
  }

  const constraintChecks = await validateConstraints(connection)
  return { ...actual, constraintChecks }
}

const [sql, importMapSql] = await Promise.all([
  readFile(schemaPath, 'utf8'),
  readFile(importMapSchemaPath, 'utf8'),
])
const schemaExpectations = inspectSql(sql, importMapSql)
const sqlCounts = {
  businessTables: schemaExpectations.businessTables,
  foreignKeys: schemaExpectations.foreignKeys,
  businessUniqueIndexes: schemaExpectations.businessUniqueIndexes,
  businessChecks: schemaExpectations.businessChecks,
  technicalTables: schemaExpectations.technicalTables,
  technicalUniqueIndexes: schemaExpectations.technicalUniqueIndexes,
}
const args = process.argv.slice(2)

if (args.includes('--check-only')) {
  console.log(JSON.stringify({
    status: 'STATIC_SCHEMA_VALID',
    ...sqlCounts,
  }, null, 2))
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
    const columnExistedBeforeMigration = columns.length > 0
    let columnAdded = false
    if (columns.length === 0) {
      try {
        await connection.query(
          "ALTER TABLE propuestas ADD COLUMN verificacion ENUM('AUTOMATICA','HUMANA') NULL AFTER verificada",
        )
        columnAdded = true
      } catch (error) {
        console.log(JSON.stringify({
          migration: {
            status: 'FAILED',
            columnExistedBeforeMigration,
            columnAdded: false,
            errorCode: error?.code ?? null,
            error: error instanceof Error ? error.message : 'Error desconocido al ejecutar ALTER TABLE.',
            destructiveStatementsExecuted: false,
          },
        }, null, 2))
        throw error
      }
    }
    const [migrationColumnRows] = await connection.execute(
      `SELECT column_type, is_nullable
         FROM information_schema.columns
        WHERE table_schema = ? AND table_name = 'propuestas'
          AND column_name = 'verificacion'`,
      [databaseName],
    )
    const migrationColumn = migrationColumnRows[0] ?? null
    const migrationStatus = {
      status: columnAdded ? 'VERIFICATION_COLUMN_ADDED' : 'VERIFICATION_COLUMN_ALREADY_PRESENT',
      database: databaseName,
      columnExistedBeforeMigration,
      columnAdded,
      column: migrationColumn,
      destructiveStatementsExecuted: false,
    }
    console.log(JSON.stringify({ migration: migrationStatus }, null, 2))
    assert.ok(migrationColumn, 'ALTER terminó sin dejar propuestas.verificacion disponible.')
    assert.equal(
      String(migrationColumn.column_type).toLowerCase(),
      "enum('automatica','humana')",
      'propuestas.verificacion debe ser ENUM(AUTOMATICA,HUMANA).',
    )
    assert.equal(migrationColumn.is_nullable, 'YES')

    const actual = await validateDatabase(connection)
    console.log(JSON.stringify({
      status: 'SCHEMA_VALIDATED',
      migration: migrationStatus,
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
