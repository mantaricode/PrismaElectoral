import type { RowDataPacket } from 'mysql2'
import { pool } from '../db/pool.js'
import { getScopedConnection } from '../db/transaction.js'
import { AppError } from '../errors.js'
import type { PartyCatalogQuery, SourceCatalogQuery } from '../validation/databaseSchemas.js'

const partySortColumns: Record<PartyCatalogQuery['sortBy'], string> = {
  id: 'id',
  nombre: 'nombre',
  siglas: 'siglas',
  estado_registro: 'estado_registro',
}

const sourceSortColumns: Record<SourceCatalogQuery['sortBy'], string> = {
  id: 'id',
  titulo: 'titulo',
  entidad_emisora: 'entidad_emisora',
  fecha_publicacion: 'fecha_publicacion',
  naturaleza: 'naturaleza',
  tipo_documento: 'tipo_documento',
  estado_verificacion: 'estado_verificacion',
}

function executor() {
  const scopedConnection = getScopedConnection()
  if (scopedConnection) return scopedConnection
  if (!pool) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'La base de datos no está configurada.')
  return pool
}

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

export class CatalogRepository {
  async listParties(filters: PartyCatalogQuery, offset: number) {
    const conditions: string[] = []
    const values: (string | number)[] = []
    if (filters.search) {
      conditions.push('(nombre LIKE ? OR siglas LIKE ?)')
      values.push(`%${filters.search}%`, `%${filters.search}%`)
    }
    if (filters.estado_registro) {
      conditions.push('estado_registro = ?')
      values.push(filters.estado_registro)
    }
    if (filters.activo !== undefined) {
      conditions.push('activo = ?')
      values.push(filters.activo ? 1 : 0)
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
    const connection = executor()
    const [countRows] = await connection.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM partidos_politicos${where}`,
      values,
    )
    const sortColumn = partySortColumns[filters.sortBy]
    const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC'
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT id, nombre, siglas, descripcion, sitio_web, logo_url, estado_registro, activo
       FROM partidos_politicos${where}
       ORDER BY \`${sortColumn}\` ${direction}, id ASC
       LIMIT ? OFFSET ?`,
      [...values, filters.limit, offset],
    )
    return {
      data: rows.map((row) => ({
        id: Number(row.id),
        name: row.nombre as string,
        acronym: row.siglas as string | null,
        description: row.descripcion as string | null,
        website: row.sitio_web as string | null,
        logoUrl: row.logo_url as string | null,
        registrationStatus: row.estado_registro as string,
        active: Number(row.activo) === 1,
      })),
      total: Number(countRows[0]?.total ?? 0),
    }
  }

  async listSources(filters: SourceCatalogQuery, offset: number) {
    const conditions: string[] = []
    const values: (string | number)[] = []
    if (filters.search) {
      conditions.push('(titulo LIKE ? OR entidad_emisora LIKE ?)')
      values.push(`%${filters.search}%`, `%${filters.search}%`)
    }
    if (filters.naturaleza) {
      conditions.push('naturaleza = ?')
      values.push(filters.naturaleza)
    }
    if (filters.tipo_documento) {
      conditions.push('tipo_documento = ?')
      values.push(filters.tipo_documento)
    }
    if (filters.entidad_emisora) {
      conditions.push('entidad_emisora = ?')
      values.push(filters.entidad_emisora)
    }
    if (filters.estado_verificacion) {
      conditions.push('estado_verificacion = ?')
      values.push(filters.estado_verificacion)
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
    const connection = executor()
    const [countRows] = await connection.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM fuentes${where}`,
      values,
    )
    const sortColumn = sourceSortColumns[filters.sortBy]
    const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC'
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT id, titulo, entidad_emisora, DATE_FORMAT(fecha_publicacion, '%Y-%m-%d') AS fecha_publicacion, url_original,
        tipo_documento, naturaleza, estado_verificacion
       FROM fuentes${where}
       ORDER BY \`${sortColumn}\` ${direction}, id ASC
       LIMIT ? OFFSET ?`,
      [...values, filters.limit, offset],
    )
    return {
      data: rows.map((row) => ({
        id: Number(row.id),
        title: row.titulo as string,
        issuingOrganization: row.entidad_emisora as string | null,
        publishedAt: dateOnly(row.fecha_publicacion),
        url: row.url_original as string | null,
        sourceType: row.tipo_documento as string,
        nature: row.naturaleza as string,
        verificationStatus: row.estado_verificacion as string,
      })),
      total: Number(countRows[0]?.total ?? 0),
    }
  }
}
