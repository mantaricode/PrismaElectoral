import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import { pool } from '../db/pool.js'
import { getScopedConnection } from '../db/transaction.js'
import { AppError } from '../errors.js'

const formulaRoles = ['PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2'] as const
const formulaRoleSql = "'PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2'"

function executor(): Pool | PoolConnection {
  const scopedConnection = getScopedConnection()
  if (scopedConnection) return scopedConnection
  if (!pool) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'El catálogo no está disponible porque la base de datos no está configurada.')
  return pool
}

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function sourceFrom(row: RowDataPacket, prefix = 'fuente_') {
  return {
    id: Number(row[`${prefix}id`]),
    name: row[`${prefix}nombre`] as string,
    category: row[`${prefix}categoria`] as 'OFICIAL' | 'TERCIARIA',
    subtype: row[`${prefix}subtipo`] as string,
    url: row[`${prefix}url_principal`] as string,
  }
}

const sourceColumns = `f.fuente_id AS fuente_id, f.nombre AS fuente_nombre,
  f.categoria AS fuente_categoria, f.subtipo AS fuente_subtipo,
  f.url_principal AS fuente_url_principal`

export class CandidateRepository {
  async listCandidates(search?: string) {
    const values: string[] = []
    let searchCondition = ''
    if (search?.trim()) {
      searchCondition = 'AND c.nombres_completos LIKE ?'
      values.push(`%${search.trim()}%`)
    }

    const [rows] = await executor().execute<RowDataPacket[]>(
      `SELECT c.candidato_id, c.nombres_completos, c.url_foto, po.cargo,
        po.estado_inscripcion, p.partido_id, p.nombre_oficial, p.siglas, p.url_logo
       FROM postulaciones po
       JOIN candidatos c ON c.candidato_id = po.candidato_id
       JOIN partidos p ON p.partido_id = po.partido_id
       WHERE po.cargo IN (${formulaRoleSql}) ${searchCondition}
       ORDER BY p.nombre_oficial COLLATE utf8mb4_unicode_ci,
         FIELD(po.cargo, 'PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2'),
         c.nombres_completos COLLATE utf8mb4_unicode_ci, c.candidato_id`,
      values,
    )

    return rows.map((row) => ({
      id: Number(row.candidato_id),
      name: row.nombres_completos as string,
      photoUrl: row.url_foto as string | null,
      cargo: row.cargo as typeof formulaRoles[number],
      estadoInscripcion: row.estado_inscripcion as string,
      party: {
        id: Number(row.partido_id),
        name: row.nombre_oficial as string,
        siglas: row.siglas as string | null,
        logoUrl: row.url_logo as string | null,
      },
    }))
  }

  async getCandidateProfile(id: number) {
    const connection = executor()
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT c.candidato_id, c.nombres_completos, c.url_foto, po.cargo,
        po.estado_inscripcion, p.partido_id, p.nombre_oficial, p.siglas,
        p.descripcion_corta, p.url_logo
       FROM candidatos c
       JOIN postulaciones po ON po.candidato_id = c.candidato_id
       JOIN partidos p ON p.partido_id = po.partido_id
       WHERE c.candidato_id = ? AND po.cargo IN (${formulaRoleSql})
       ORDER BY FIELD(po.cargo, 'PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2')
       LIMIT 1`,
      [id],
    )
    const row = rows[0]
    if (!row) return null

    const [cvRows, trajectoryRows, declarationRows, caseRows, videoRows] = await Promise.all([
      connection.execute<RowDataPacket[]>(
        `SELECT hv.fecha_nacimiento, hv.lugar_nacimiento, hv.grado_academico_maximo,
          hv.educacion_tecnica, hv.estudios_posgrado, hv.anio_declaracion,
          hv.ingresos_totales, hv.ingresos_publicos, hv.ingresos_privados,
          hv.valor_inmuebles, hv.cantidad_inmuebles, hv.valor_muebles,
          hv.cantidad_vehiculos, hv.acciones_empresas, ${sourceColumns}
         FROM candidato_hoja_vida hv
         LEFT JOIN fuentes f ON f.fuente_id = hv.fuente_id
         WHERE hv.candidato_id = ?`,
        [id],
      ),
      connection.execute<RowDataPacket[]>(
        `SELECT trayectoria_id, categoria, anio_inicio, anio_fin,
          cargo_o_puesto, institucion, nota
         FROM candidato_trayectoria
         WHERE candidato_id = ?
         ORDER BY anio_inicio, trayectoria_id`,
        [id],
      ),
      connection.execute<RowDataPacket[]>(
        `SELECT d.sentencias_penales, d.detalle_sentencias,
          d.obligaciones_familiares, d.detalle_obligaciones,
          d.anotaciones_jee, d.observaciones_patrimonio,
          DATE_FORMAT(d.verificado_en, '%Y-%m-%d') AS verificado_en,
          ${sourceColumns}
         FROM candidato_declaraciones d
         LEFT JOIN fuentes f ON f.fuente_id = d.fuente_id
         WHERE d.candidato_id = ?`,
        [id],
      ),
      connection.execute<RowDataPacket[]>(
        `SELECT caso_id, titulo, resumen_corto, origen, estado_caso,
          DATE_FORMAT(fecha_publicacion, '%Y-%m-%d') AS fecha_publicacion,
          url_noticia, DATE_FORMAT(verificado_en, '%Y-%m-%d') AS verificado_en,
          ${sourceColumns}
         FROM casos_vinculados cv
         JOIN fuentes f ON f.fuente_id = cv.fuente_id
         WHERE candidato_id = ? AND cv.verificado_en IS NOT NULL
         ORDER BY fecha_publicacion DESC, caso_id`,
        [id],
      ),
      connection.execute<RowDataPacket[]>(
        `SELECT video_id, titulo_video, youtube_id,
          DATE_FORMAT(fecha_publicacion, '%Y-%m-%d') AS fecha_publicacion,
          resumen_contexto, ${sourceColumns}
         FROM videos_cobertura vc
         JOIN fuentes f ON f.fuente_id = vc.fuente_id
         WHERE candidato_id = ?
         ORDER BY fecha_publicacion DESC, video_id`,
        [id],
      ),
    ])

    const cv = cvRows[0][0]
    const declarations = declarationRows[0][0]
    return {
      id: Number(row.candidato_id),
      name: row.nombres_completos as string,
      photoUrl: row.url_foto as string | null,
      cargo: row.cargo as typeof formulaRoles[number],
      estadoInscripcion: row.estado_inscripcion as string,
      party: {
        id: Number(row.partido_id),
        name: row.nombre_oficial as string,
        siglas: row.siglas as string | null,
        description: row.descripcion_corta as string | null,
        logoUrl: row.url_logo as string | null,
      },
      hojaVida: cv ? {
        fechaNacimiento: dateOnly(cv.fecha_nacimiento),
        lugarNacimiento: cv.lugar_nacimiento as string | null,
        gradoAcademicoMaximo: cv.grado_academico_maximo as string | null,
        educacionTecnica: cv.educacion_tecnica as string | null,
        estudiosPosgrado: cv.estudios_posgrado as string | null,
        anioDeclaracion: cv.anio_declaracion === null ? null : Number(cv.anio_declaracion),
        ingresosTotales: cv.ingresos_totales as string | null,
        ingresosPublicos: cv.ingresos_publicos as string | null,
        ingresosPrivados: cv.ingresos_privados as string | null,
        valorInmuebles: cv.valor_inmuebles as string | null,
        cantidadInmuebles: cv.cantidad_inmuebles === null ? null : Number(cv.cantidad_inmuebles),
        valorMuebles: cv.valor_muebles as string | null,
        cantidadVehiculos: cv.cantidad_vehiculos === null ? null : Number(cv.cantidad_vehiculos),
        accionesEmpresas: cv.acciones_empresas as string | null,
        source: cv.fuente_id === null ? null : sourceFrom(cv),
      } : null,
      trayectoria: trajectoryRows[0].map((item) => ({
        id: Number(item.trayectoria_id),
        categoria: item.categoria as string,
        anioInicio: item.anio_inicio === null ? null : Number(item.anio_inicio),
        anioFin: item.anio_fin === null ? null : Number(item.anio_fin),
        cargoOPuesto: item.cargo_o_puesto as string,
        institucion: item.institucion as string,
        nota: item.nota as string | null,
      })),
      declaraciones: declarations ? {
        sentenciasPenales: declarations.sentencias_penales as string | null,
        detalleSentencias: declarations.detalle_sentencias as string | null,
        obligacionesFamiliares: declarations.obligaciones_familiares as string | null,
        detalleObligaciones: declarations.detalle_obligaciones as string | null,
        anotacionesJee: declarations.anotaciones_jee as string | null,
        observacionesPatrimonio: declarations.observaciones_patrimonio as string | null,
        verificadoEn: dateOnly(declarations.verificado_en),
        source: declarations.fuente_id === null ? null : sourceFrom(declarations),
      } : null,
      casos: caseRows[0].map((item) => ({
        id: Number(item.caso_id),
        titulo: item.titulo as string,
        resumen: item.resumen_corto as string,
        origen: item.origen as string,
        estado: item.estado_caso as string,
        estadoCaso: item.estado_caso as string,
        fechaPublicacion: dateOnly(item.fecha_publicacion),
        url: item.url_noticia as string,
        verificadoEn: dateOnly(item.verificado_en),
        source: sourceFrom(item),
      })),
      videos: videoRows[0].map((item) => ({
        id: Number(item.video_id),
        titulo: item.titulo_video as string,
        youtubeId: item.youtube_id as string,
        fechaPublicacion: dateOnly(item.fecha_publicacion),
        resumenContexto: item.resumen_contexto as string,
        source: sourceFrom(item),
      })),
    }
  }
}
