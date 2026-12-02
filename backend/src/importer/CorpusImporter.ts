import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import type { ExecuteValues } from 'mysql2'
import type { CorpusCollectionName } from '../validation/corpusSchemas.js'
import { calculateProcessingOrder } from './corpus.js'
import { withTransaction } from '../db/transaction.js'

type CorpusRecord = Record<string, unknown> & { externalId: string }
type ValidCollections = Record<CorpusCollectionName, CorpusRecord[]>

export type CorpusImportSummary = {
  totalProcessed: number
  inserted: number
  updated: number
  skipped: number
  errors: number
}

export type CorpusImportReport = {
  mode: 'APPLY'
  database: string
  databaseConnection: boolean
  writesPerformed: boolean
  applyEnabled: boolean
  status: 'COMPLETED' | 'FAILED'
  summary: CorpusImportSummary
  collections: Record<CorpusCollectionName, {
    table: string
    processed: number
    inserted: number
    updated: number
    skipped: number
  }>
  transaction: 'COMMITTED' | 'ROLLED_BACK'
  errors: string[]
}

export const corpusTableNames: Record<CorpusCollectionName, string> = {
  elections: 'elecciones',
  parties: 'partidos_politicos',
  candidates: 'candidatos',
  candidacies: 'candidaturas',
  government_plans: 'planes_gobierno',
  topics: 'temas',
  sources: 'fuentes',
  proposals: 'propuestas',
  proposal_actions: 'propuesta_acciones',
  proposal_indicators: 'propuesta_indicadores',
  proposal_topics: 'propuesta_tema',
  plan_sources: 'plan_fuente',
  proposal_evidence: 'propuesta_evidencia',
  candidate_evidence: 'candidato_evidencia',
  party_evidence: 'partido_evidencia',
  antecedents: 'antecedentes',
  antecedent_evidence: 'antecedente_evidencia',
  documentary_conflicts: 'conflictos_documentales',
  conflict_sources: 'conflicto_fuente',
}

const compositeCollections = new Set<CorpusCollectionName>(['proposal_topics'])

const fieldMaps: Record<CorpusCollectionName, ReadonlyArray<readonly [string, string]>> = {
  elections: [['name','nombre'],['type','tipo_eleccion'],['country','pais'],['votingDate','fecha_votacion'],['governmentPeriod','periodo_gobierno'],['status','estado'],['description','descripcion']],
  parties: [['name','nombre'],['acronym','siglas'],['description','descripcion'],['website','sitio_web'],['logoUrl','logo_url'],['registrationStatus','estado_registro'],['active','activo']],
  candidates: [['fullName','nombre_completo'],['biography','biografia'],['photoUrl','fotografia_url'],['birthDate','fecha_nacimiento'],['active','activo']],
  candidacies: [['office','cargo_postulado'],['registrationStatus','estado_inscripcion'],['listNumber','numero_lista'],['notes','observaciones']],
  government_plans: [['title','titulo'],['description','descripcion'],['period','periodo'],['documentVersion','version_documento'],['verificationStatus','estado_verificacion']],
  topics: [['name','nombre'],['slug','slug'],['description','descripcion'],['active','activo']],
  sources: [['nature','naturaleza'],['documentType','tipo_documento'],['title','titulo'],['issuer','entidad_emisora'],['publishedAt','fecha_publicacion'],['consultedAt','fecha_consulta'],['url','url_original'],['fileName','nombre_archivo'],['documentPath','ruta_archivo'],['mimeType','tipo_mime'],['pageCount','numero_paginas'],['sha256','hash_sha256'],['verificationStatus','estado_verificacion'],['notes','observaciones']],
  proposals: [['code','codigo'],['title','titulo'],['summary','resumen'],['objective','objetivo'],['targetPopulation','poblacion_objetivo'],['territorialScope','alcance_territorial'],['generalTimeline','plazo_general'],['documentOrder','orden_documento'],['verificationStatus','estado_verificacion']],
  proposal_actions: [['description','descripcion'],['order','orden']],
  proposal_indicators: [['name','nombre'],['description','descripcion'],['baselineValue','valor_base'],['targetValue','valor_objetivo'],['unit','unidad_medida'],['baselineYear','anio_base'],['targetYear','anio_objetivo'],['textualGoal','meta_textual']],
  proposal_topics: [['isPrimary','es_principal']],
  plan_sources: [['documentRole','rol_documental'],['isPrimary','es_fuente_principal'],['notes','observaciones']],
  proposal_evidence: [['pdfPageStart','pagina_pdf_inicio'],['pdfPageEnd','pagina_pdf_fin'],['printedPageStart','pagina_impresa_inicio'],['printedPageEnd','pagina_impresa_fin'],['literalExcerpt','extracto_literal'],['evidenceRole','rol_evidencia'],['verificationStatus','estado_verificacion'],['notes','observaciones']],
  candidate_evidence: [['supportedData','dato_respaldado'],['literalExcerpt','extracto_literal'],['pdfPageStart','pagina_pdf_inicio'],['pdfPageEnd','pagina_pdf_fin'],['printedPageStart','pagina_impresa_inicio'],['printedPageEnd','pagina_impresa_fin'],['verificationStatus','estado_verificacion'],['isPrimary','es_evidencia_principal'],['notes','observaciones']],
  party_evidence: [['supportedData','dato_respaldado'],['literalExcerpt','extracto_literal'],['pdfPageStart','pagina_pdf_inicio'],['pdfPageEnd','pagina_pdf_fin'],['printedPageStart','pagina_impresa_inicio'],['printedPageEnd','pagina_impresa_fin'],['verificationStatus','estado_verificacion'],['isPrimary','es_evidencia_principal'],['notes','observaciones']],
  antecedents: [['title','titulo'],['description','descripcion'],['type','tipo_antecedente'],['legalStatus','estado_juridico'],['caseIdentifier','identificador_proceso'],['eventDate','fecha_hecho'],['registeredDate','fecha_registro'],['statusAsOfDate','fecha_corte_estado'],['verificationStatus','estado_verificacion']],
  antecedent_evidence: [['pdfPageStart','pagina_pdf_inicio'],['pdfPageEnd','pagina_pdf_fin'],['printedPageStart','pagina_impresa_inicio'],['printedPageEnd','pagina_impresa_fin'],['literalExcerpt','extracto_literal'],['evidenceRole','rol_evidencia'],['verificationStatus','estado_verificacion'],['notes','observaciones']],
  documentary_conflicts: [['type','tipo_conflicto'],['description','descripcion_conflicto'],['status','estado'],['resolutionCriteria','criterio_resolucion'],['resolvedAt','resuelto_en']],
  conflict_sources: [['pdfPage','pagina_pdf'],['literalExcerpt','extracto_literal'],['role','papel_en_conflicto'],['notes','observaciones']],
}

const relationMaps: Partial<Record<CorpusCollectionName, ReadonlyArray<readonly [string, string, CorpusCollectionName]>>> = {
  candidacies: [['electionId','eleccion_id','elections'],['candidateId','candidato_id','candidates'],['partyId','partido_id','parties']],
  government_plans: [['electionId','eleccion_id','elections'],['partyId','partido_id','parties']],
  proposals: [['planId','plan_id','government_plans']],
  proposal_actions: [['proposalId','propuesta_id','proposals']],
  proposal_indicators: [['proposalId','propuesta_id','proposals']],
  proposal_topics: [['proposalId','propuesta_id','proposals'],['topicId','tema_id','topics']],
  plan_sources: [['planId','plan_id','government_plans'],['sourceId','fuente_id','sources']],
  proposal_evidence: [['proposalId','propuesta_id','proposals'],['sourceId','fuente_id','sources']],
  candidate_evidence: [['candidateId','candidato_id','candidates'],['sourceId','fuente_id','sources']],
  party_evidence: [['partyId','partido_id','parties'],['sourceId','fuente_id','sources']],
  antecedents: [['candidateId','candidato_id','candidates']],
  antecedent_evidence: [['antecedentId','antecedente_id','antecedents'],['sourceId','fuente_id','sources']],
  conflict_sources: [['conflictId','conflicto_id','documentary_conflicts'],['sourceId','fuente_id','sources']],
}

function quoteIdentifier(value: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) throw new Error(`Identificador SQL no permitido: ${value}`)
  return `\`${value}\``
}

function sqlValue(value: unknown): ExecuteValues {
  if (value === null) return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return value
  if (value instanceof Uint8Array) return value
  throw new Error(`Valor SQL no soportado: ${String(value)}.`)
}

export function sortTopicsParentFirst(records: readonly CorpusRecord[]): CorpusRecord[] {
  const byId = new Map(records.map((record) => [record.externalId, record]))
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const result: CorpusRecord[] = []

  const visit = (record: CorpusRecord) => {
    if (visited.has(record.externalId)) return
    if (visiting.has(record.externalId)) throw new Error(`Ciclo de tema padre detectado en ${record.externalId}.`)
    visiting.add(record.externalId)
    const parentId = record.parentTopicId
    if (typeof parentId === 'string') {
      const parent = byId.get(parentId)
      if (!parent) throw new Error(`Tema padre inexistente ${parentId} para ${record.externalId}.`)
      visit(parent)
    }
    visiting.delete(record.externalId)
    visited.add(record.externalId)
    result.push(record)
  }
  for (const record of records) visit(record)
  return result
}

export class CorpusImporter {
  constructor(private readonly databaseName = 'prisma_electoral_bd') {}

  async apply(collections: ValidCollections): Promise<CorpusImportReport> {
    const collectionStats = Object.fromEntries(
      (Object.keys(corpusTableNames) as CorpusCollectionName[]).map((name) => [
        name,
        { table: corpusTableNames[name], processed: collections[name]?.length ?? 0, inserted: 0, updated: 0, skipped: 0 },
      ]),
    ) as CorpusImportReport['collections']
    const errors: string[] = []
    let resultStatus: CorpusImportReport['transaction'] = 'ROLLED_BACK'
    let writesPerformed = false
    let summary: CorpusImportSummary = { totalProcessed: 0, inserted: 0, updated: 0, skipped: 0, errors: 0 }

    try {
      await withTransaction(async (connection) => {
        await this.verifyDatabase(connection)
        const [lockRows] = await connection.execute<RowDataPacket[]>(
          'SELECT GET_LOCK(?, 30) AS acquired',
          ['prisma_electoral_corpus_import'],
        )
        if (Number(lockRows[0]?.acquired ?? 0) !== 1) throw new Error('Otra importación del corpus está en ejecución.')

        try {
          const resolved = new Map<string, number>()
          const processing = calculateProcessingOrder()
          for (const collectionName of processing.order) {
            const records = collectionName === 'topics'
              ? sortTopicsParentFirst(collections.topics)
              : [...(collections[collectionName] ?? [])]

            for (const record of records) {
              writesPerformed = true
              const action = await this.upsertRecord(connection, collectionName, record, resolved)
              collectionStats[collectionName][action === 'inserted' ? 'inserted' : 'updated']++
            }
          }
        } finally {
          await connection.execute('SELECT RELEASE_LOCK(?) AS released', ['prisma_electoral_corpus_import'])
        }
      })
      resultStatus = 'COMMITTED'
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error desconocido durante la importación.'
      errors.push(message)
    }

    summary = {
      totalProcessed: Object.values(collectionStats).reduce((sum, item) => sum + item.processed, 0),
      inserted: Object.values(collectionStats).reduce((sum, item) => sum + item.inserted, 0),
      updated: Object.values(collectionStats).reduce((sum, item) => sum + item.updated, 0),
      skipped: Object.values(collectionStats).reduce((sum, item) => sum + item.skipped, 0),
      errors: errors.length,
    }
    return {
      mode: 'APPLY',
      database: this.databaseName,
      databaseConnection: errors.length === 0,
      writesPerformed,
      applyEnabled: true,
      status: errors.length === 0 ? 'COMPLETED' : 'FAILED',
      summary,
      collections: collectionStats,
      transaction: resultStatus,
      errors,
    }
  }

  private async verifyDatabase(connection: PoolConnection) {
    const [databaseRows] = await connection.query<RowDataPacket[]>('SELECT DATABASE() AS database_name')
    const activeDatabase = databaseRows[0]?.database_name
    if (activeDatabase !== this.databaseName) {
      throw new Error(`Base activa inesperada: ${String(activeDatabase)}. Se esperaba ${this.databaseName}.`)
    }

    const [tables] = await connection.query<RowDataPacket[]>(
      `SELECT TABLE_NAME AS table_name FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [this.databaseName, ...Object.values(corpusTableNames), 'corpus_import_map'],
    )
    const existing = new Set(tables.map((row) => String(row.table_name)))
    const missing = [...Object.values(corpusTableNames), 'corpus_import_map'].filter((table) => !existing.has(table))
    if (missing.length > 0) throw new Error(`Faltan tablas requeridas: ${missing.join(', ')}.`)
  }

  private async resolveMap(connection: PoolConnection, collection: CorpusCollectionName, externalId: string) {
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT table_name, record_key_json
       FROM corpus_import_map
       WHERE collection_name = ? AND external_id = ?`,
      [collection, externalId],
    )
    const row = rows[0]
    if (!row) return undefined
    if (String(row.table_name) !== corpusTableNames[collection]) {
      throw new Error(`Mapeo inconsistente para ${collection}[${externalId}]: table_name=${String(row.table_name)}.`)
    }
    let key: unknown
    try {
      key = typeof row.record_key_json === 'string' ? JSON.parse(row.record_key_json) : row.record_key_json
    } catch {
      throw new Error(`record_key_json inválido para ${collection}[${externalId}].`)
    }
    if (typeof key !== 'object' || key === null) throw new Error(`Clave interna inválida para ${collection}[${externalId}].`)
    return key as Record<string, unknown>
  }

  private async resolveForeignKey(
    connection: PoolConnection,
    sourceCollection: CorpusCollectionName,
    sourceExternalId: string,
    field: string,
    targetCollection: CorpusCollectionName,
    targetExternalId: unknown,
  ): Promise<number> {
    if (typeof targetExternalId !== 'string') throw new Error(`Referencia inválida ${sourceCollection}[${sourceExternalId}].${field}.`)
    const key = await this.resolveMap(connection, targetCollection, targetExternalId)
    if (!key) throw new Error(`Referencia no resuelta ${sourceCollection}[${sourceExternalId}].${field}=${targetExternalId}.`)
    const id = typeof key.id === 'number' ? key.id : Number(key.id)
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Clave interna inválida para ${targetCollection}[${targetExternalId}].`)
    return id
  }

  private async rowExists(connection: PoolConnection, table: string, key: Record<string, unknown>): Promise<boolean> {
    const entries = Object.entries(key)
    if (entries.length === 0) return false
    const where = entries.map(([column]) => `${quoteIdentifier(column)} = ?`).join(' AND ')
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT 1 FROM ${quoteIdentifier(table)} WHERE ${where} LIMIT 1`,
      entries.map(([, value]) => sqlValue(value)),
    )
    return rows.length > 0
  }

  private async upsertRecord(
    connection: PoolConnection,
    collection: CorpusCollectionName,
    record: CorpusRecord,
    resolved: Map<string, number>,
  ): Promise<'inserted' | 'updated'> {
    const externalId = record.externalId
    const table = corpusTableNames[collection]
    const values: Record<string, unknown> = {}

    for (const [sourceField, sqlColumn] of fieldMaps[collection]) {
      if (Object.hasOwn(record, sourceField) && record[sourceField] !== undefined) {
        values[sqlColumn] = record[sourceField]
      }
    }

    if (collection === 'topics' && Object.hasOwn(record, 'parentTopicId')) {
      if (record.parentTopicId === null) values.tema_padre_id = null
      else if (typeof record.parentTopicId === 'string') {
        values.tema_padre_id = await this.resolveForeignKey(connection, collection, externalId, 'parentTopicId', 'topics', record.parentTopicId)
      }
    }

    for (const relation of relationMaps[collection] ?? []) {
      const [sourceField, sqlColumn, targetCollection] = relation
      if (Object.hasOwn(record, sourceField)) {
        values[sqlColumn] = await this.resolveForeignKey(connection, collection, externalId, sourceField, targetCollection, record[sourceField])
      }
    }

    if (collection === 'documentary_conflicts') {
      const targets: Array<readonly [string, string, CorpusCollectionName]> = [
        ['proposalId','propuesta_id','proposals'], ['antecedentId','antecedente_id','antecedents'],
        ['candidateId','candidato_id','candidates'], ['partyId','partido_id','parties'], ['planId','plan_id','government_plans'],
      ]
      for (const [sourceField, sqlColumn, targetCollection] of targets) {
        if (Object.hasOwn(record, sourceField) && record[sourceField] !== undefined) {
          values[sqlColumn] = await this.resolveForeignKey(connection, collection, externalId, sourceField, targetCollection, record[sourceField])
        }
      }
    }

    const existingKey = await this.resolveMap(connection, collection, externalId)
    if (existingKey) {
      if (!(await this.rowExists(connection, table, existingKey))) {
        throw new Error(`El externalId ${collection}[${externalId}] está mapeado, pero su registro SQL no existe.`)
      }
      if (compositeCollections.has(collection)) {
        const entries = Object.entries(existingKey)
        const setEntries = Object.entries(values)
        if (setEntries.length > 0) {
          const setClause = setEntries.map(([column]) => `${quoteIdentifier(column)} = ?`).join(', ')
          const whereClause = entries.map(([column]) => `${quoteIdentifier(column)} = ?`).join(' AND ')
          await connection.execute(
            `UPDATE ${quoteIdentifier(table)} SET ${setClause} WHERE ${whereClause}`,
            [...setEntries.map(([, value]) => sqlValue(value)), ...entries.map(([, value]) => sqlValue(value))],
          )
        }
      } else {
        const setEntries = Object.entries(values)
        if (setEntries.length > 0) {
          const setClause = setEntries.map(([column]) => `${quoteIdentifier(column)} = ?`).join(', ')
          await connection.execute(
            `UPDATE ${quoteIdentifier(table)} SET ${setClause} WHERE id = ?`,
            [...setEntries.map(([, value]) => sqlValue(value)), sqlValue(existingKey.id)],
          )
        }
      }
      resolved.set(`${collection}:${externalId}`, Number(existingKey.id ?? existingKey.propuesta_id))
      return 'updated'
    }

    const columns = Object.keys(values)
    if (columns.length === 0) throw new Error(`No hay columnas para insertar ${collection}[${externalId}].`)
    const insertSql = `INSERT INTO ${quoteIdentifier(table)} (${columns.map(quoteIdentifier).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`
    const [insertResult] = await connection.execute<ResultSetHeader>(
      insertSql,
      columns.map((column) => sqlValue(values[column])),
    )

    let key: Record<string, unknown>
    if (compositeCollections.has(collection)) {
      const proposalId = values.propuesta_id
      const topicId = values.tema_id
      if (typeof proposalId !== 'number' || typeof topicId !== 'number') {
        throw new Error(`No se pudo construir la clave compuesta de ${collection}[${externalId}].`)
      }
      key = { propuesta_id: proposalId, tema_id: topicId }
    } else {
      if (!insertResult.insertId) throw new Error(`No se obtuvo el identificador interno de ${collection}[${externalId}].`)
      key = { id: insertResult.insertId }
    }

    await connection.execute(
      `INSERT INTO corpus_import_map
       (collection_name, external_id, table_name, record_key_json)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE table_name = VALUES(table_name), record_key_json = VALUES(record_key_json), updated_at = CURRENT_TIMESTAMP`,
      [collection, externalId, table, JSON.stringify(key)].map((value) => sqlValue(value)),
    )
    resolved.set(`${collection}:${externalId}`, compositeCollections.has(collection)
      ? Number((key as Record<string, number>).propuesta_id)
      : Number(insertResult.insertId))
    return 'inserted'
  }
}
