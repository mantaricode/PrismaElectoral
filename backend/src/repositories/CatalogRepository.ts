import type { RowDataPacket } from 'mysql2'
import type { Pool, PoolConnection } from 'mysql2/promise'
import { pool } from '../db/pool.js'
import { getScopedConnection } from '../db/transaction.js'
import { AppError } from '../errors.js'
import type {
  OrganizationQuery,
  PartyCatalogQuery,
  PartyPlanQuery,
  SourceCatalogQuery,
} from '../validation/databaseSchemas.js'

function executor(): Pool | PoolConnection {
  const scopedConnection = getScopedConnection()
  if (scopedConnection) return scopedConnection
  if (!pool) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'El catálogo no está disponible porque la base de datos no está configurada.')
  return pool
}

function sourceFrom(row: RowDataPacket, prefix = 'fuente_') {
  return {
    id: Number(row[`${prefix}id`]),
    name: row[`${prefix}nombre`] as string,
    category: row[`${prefix}categoria`] as 'OFICIAL' | 'TERCIARIA',
    subtype: row[`${prefix}subtipo`] as string,
    description: row[`${prefix}descripcion_uso`] as string | null,
    url: row[`${prefix}url_principal`] as string,
    iconUrl: row[`${prefix}url_icono`] as string | null,
  }
}

const sourceColumns = `f.fuente_id AS fuente_id, f.nombre AS fuente_nombre,
  f.categoria AS fuente_categoria, f.subtipo AS fuente_subtipo,
  f.descripcion_uso AS fuente_descripcion_uso, f.url_principal AS fuente_url_principal,
  f.url_icono AS fuente_url_icono`

export class CatalogRepository {
  async listParties(filters: PartyCatalogQuery, offset: number) {
    const conditions: string[] = []
    const values: (string | number)[] = []
    if (filters.search) {
      conditions.push('(nombre_oficial LIKE ? OR siglas LIKE ?)')
      values.push(`%${filters.search}%`, `%${filters.search}%`)
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
    const connection = executor()
    const [countRows] = await connection.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM partidos${where}`,
      values,
    )
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT partido_id, nombre_oficial, siglas, lider_presidente, descripcion_corta, url_logo
       FROM partidos${where}
       ORDER BY nombre_oficial COLLATE utf8mb4_unicode_ci, partido_id
       LIMIT ? OFFSET ?`,
      [...values, filters.limit, offset],
    )
    return {
      data: rows.map((row) => ({
        id: Number(row.partido_id),
        name: row.nombre_oficial as string,
        acronym: row.siglas as string | null,
        presidentLeader: row.lider_presidente as string | null,
        shortDescription: row.descripcion_corta as string | null,
        logoUrl: row.url_logo as string | null,
      })),
      total: Number(countRows[0]?.total ?? 0),
    }
  }

  async getParty(id: number) {
    const connection = executor()
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT p.partido_id, p.nombre_oficial, p.siglas, p.url_logo,
        DATE_FORMAT(p.fecha_fundacion, '%Y-%m-%d') AS fecha_fundacion,
        p.lider_presidente, p.sede_principal,
        p.membresia_afiliados, p.descripcion_corta, p.historia_origen,
        p.historia_trayectoria, p.historia_escenario, p.posicion_espectro,
        p.ideologia_sintesis, p.fuente_espectro_id,
        f.nombre AS espectro_fuente_nombre, f.url_principal AS espectro_fuente_url
       FROM partidos p
       LEFT JOIN fuentes f ON f.fuente_id = p.fuente_espectro_id
       WHERE p.partido_id = ?
       LIMIT 1`,
      [id],
    )
    const row = rows[0]
    if (!row) return null

    const [ideologyRows, directorRows, sourceRows] = await Promise.all([
      connection.execute<RowDataPacket[]>(
        `SELECT orden, etiqueta FROM partido_ideologia
         WHERE partido_id = ? ORDER BY orden`,
        [id],
      ),
      connection.execute<RowDataPacket[]>(
        `SELECT directivo_id, cargo, nombre, orden FROM partido_directivos
         WHERE partido_id = ? ORDER BY orden, directivo_id`,
        [id],
      ),
      connection.execute<RowDataPacket[]>(
        `SELECT pf.titulo AS titulo, pf.url AS url, ${sourceColumns}
         FROM partido_fuente pf
         JOIN fuentes f ON f.fuente_id = pf.fuente_id
         WHERE pf.partido_id = ?
         ORDER BY pf.titulo, f.nombre`,
        [id],
      ),
    ])

    return {
      id: Number(row.partido_id),
      name: row.nombre_oficial as string,
      acronym: row.siglas as string | null,
      logoUrl: row.url_logo as string | null,
      foundingDate: row.fecha_fundacion as string | null,
      presidentLeader: row.lider_presidente as string | null,
      headquarters: row.sede_principal as string | null,
      affiliateCount: row.membresia_afiliados === null ? null : Number(row.membresia_afiliados),
      shortDescription: row.descripcion_corta as string | null,
      history: {
        origin: row.historia_origen as string | null,
        trajectory: row.historia_trayectoria as string | null,
        scenario2026: row.historia_escenario as string | null,
      },
      ideology: {
        summary: row.ideologia_sintesis as string | null,
        position: row.posicion_espectro as string | null,
        source: row.fuente_espectro_id === null ? null : {
          id: Number(row.fuente_espectro_id),
          name: row.espectro_fuente_nombre as string,
          url: row.espectro_fuente_url as string,
        },
        labels: ideologyRows[0].map((item) => ({
          order: Number(item.orden),
          label: item.etiqueta as string,
        })),
      },
      directors: directorRows[0].map((item) => ({
        id: Number(item.directivo_id),
        role: item.cargo as string,
        name: item.nombre as string,
        order: Number(item.orden),
      })),
      sources: sourceRows[0].map((item) => ({
        title: item.titulo as string,
        url: item.url as string,
        source: sourceFrom(item),
      })),
    }
  }

  async partyExists(id: number) {
    const [rows] = await executor().execute<RowDataPacket[]>(
      'SELECT partido_id FROM partidos WHERE partido_id = ? LIMIT 1',
      [id],
    )
    return rows.length > 0
  }

  async getPartyPlan(id: number, filters: PartyPlanQuery) {
    const connection = executor()
    const [planRows] = await connection.execute<RowDataPacket[]>(
      `SELECT pg.plan_id, pg.periodo, pg.url_pdf, pg.total_paginas,
        pg.fuente_id, f.nombre AS fuente_nombre, f.categoria AS fuente_categoria,
        f.subtipo AS fuente_subtipo, f.descripcion_uso AS fuente_descripcion_uso,
        f.url_principal AS fuente_url_principal, f.url_icono AS fuente_url_icono
       FROM planes_gobierno pg
       LEFT JOIN fuentes f ON f.fuente_id = pg.fuente_id
       WHERE pg.partido_id = ?
       ORDER BY pg.periodo DESC, pg.plan_id DESC`,
      [id],
    )
    if (planRows.length === 0) return []

    const planIds = planRows.map((plan) => Number(plan.plan_id))
    const planPlaceholders = planIds.map(() => '?').join(', ')
    const topicJoin = filters.topicId
      ? 'JOIN propuesta_tema pt ON pt.propuesta_id = pr.propuesta_id AND pt.tema_id = ? JOIN temas t ON t.tema_id = pt.tema_id'
      : 'LEFT JOIN propuesta_tema pt ON pt.propuesta_id = pr.propuesta_id LEFT JOIN temas t ON t.tema_id = pt.tema_id'
    const conditions = [`pr.plan_id IN (${planPlaceholders})`]
    const values: (number | string)[] = filters.topicId ? [filters.topicId, ...planIds] : [...planIds]
    if (filters.dimension) {
      conditions.push('t.dimension = ?')
      values.push(filters.dimension)
    }
    const [proposalRows] = await connection.execute<RowDataPacket[]>(
      `SELECT pr.propuesta_id, pr.plan_id, pr.titulo_corto, pr.resumen_conciso,
        pr.cita_textual, pr.seccion_documento, pr.pagina_pdf_inicio, pr.meta_texto,
        pr.tiene_meta, pr.tiene_plazo, pr.tiene_presupuesto, pr.tiene_responsable,
        pr.verificada, pr.verificacion, t.tema_id, t.dimension, t.nombre AS tema_nombre,
        pt.es_principal
       FROM propuestas pr
       ${topicJoin}
       WHERE ${conditions.join(' AND ')}
       ORDER BY pr.plan_id, pr.propuesta_id, t.dimension, t.nombre`,
      values,
    )

    const [topicStatsRows] = await connection.execute<RowDataPacket[]>(
      `SELECT plan_set.plan_id, t.tema_id, t.dimension, t.nombre,
        COUNT(DISTINCT CASE WHEN pt.propuesta_id IS NOT NULL THEN pr.propuesta_id END) AS total,
        COUNT(DISTINCT CASE WHEN pt.propuesta_id IS NOT NULL AND pr.verificada = TRUE THEN pr.propuesta_id END) AS verificadas,
        COUNT(DISTINCT CASE WHEN pt.propuesta_id IS NOT NULL AND pr.verificada = FALSE THEN pr.propuesta_id END) AS no_verificadas
       FROM (
         SELECT plan_id FROM planes_gobierno WHERE partido_id = ?
       ) plan_set
       CROSS JOIN temas t
       LEFT JOIN propuesta_tema pt ON pt.tema_id = t.tema_id
       LEFT JOIN propuestas pr ON pr.propuesta_id = pt.propuesta_id
         AND pr.plan_id = plan_set.plan_id
       GROUP BY plan_set.plan_id, t.tema_id, t.dimension, t.nombre
       ORDER BY plan_set.plan_id, t.dimension, t.nombre`,
      [id],
    )
    const topicStatsByPlan = new Map<number, Array<{
      topicId: number
      dimension: string
      topic: string
      total: number
      verificadas: number
      no_verificadas: number
    }>>()
    for (const row of topicStatsRows) {
      const planId = Number(row.plan_id)
      const stats = topicStatsByPlan.get(planId) ?? []
      stats.push({
        topicId: Number(row.tema_id),
        dimension: row.dimension as string,
        topic: row.nombre as string,
        total: Number(row.total),
        verificadas: Number(row.verificadas),
        no_verificadas: Number(row.no_verificadas),
      })
      topicStatsByPlan.set(planId, stats)
    }

    const proposals = new Map<number, {
      id: number
      planId: number
      title: string
      summary: string
      citation: string
      section: string | null
      pdfStartPage: number
      metaText: string | null
      hasMeta: boolean
      hasDeadline: boolean
      hasBudget: boolean
      hasResponsible: boolean
      verified: boolean
      verification: 'AUTOMATICA' | 'HUMANA' | null
      topics: Map<number, { id: number; dimension: string; name: string; primary: boolean }>
      actions: Array<{ id: number; order: number; description: string }>
      indicators: Array<{ id: number; name: string; target: string | null; targetYear: number | null }>
    }>()
    for (const item of proposalRows) {
      const proposalId = Number(item.propuesta_id)
      let proposal = proposals.get(proposalId)
      if (!proposal) {
        proposal = {
          id: proposalId,
          planId: Number(item.plan_id),
          title: item.titulo_corto,
          summary: item.resumen_conciso,
          citation: item.cita_textual,
          section: item.seccion_documento,
          pdfStartPage: Number(item.pagina_pdf_inicio),
          metaText: item.meta_texto,
          hasMeta: Boolean(item.tiene_meta),
          hasDeadline: Boolean(item.tiene_plazo),
          hasBudget: Boolean(item.tiene_presupuesto),
          hasResponsible: Boolean(item.tiene_responsable),
          verified: Boolean(item.verificada),
          verification: item.verificacion as 'AUTOMATICA' | 'HUMANA' | null,
          topics: new Map(),
          actions: [],
          indicators: [],
        }
        proposals.set(proposalId, proposal)
      }
      if (item.tema_id !== null) proposal.topics.set(Number(item.tema_id), {
        id: Number(item.tema_id),
        dimension: item.dimension as string,
        name: item.tema_nombre as string,
        primary: Boolean(item.es_principal),
      })
    }

    const proposalIds = Array.from(proposals.keys())
    if (proposalIds.length) {
      const proposalPlaceholders = proposalIds.map(() => '?').join(', ')
      const [actionRows, indicatorRows] = await Promise.all([
        connection.execute<RowDataPacket[]>(
          `SELECT accion_id, propuesta_id, orden, descripcion
           FROM propuesta_acciones WHERE propuesta_id IN (${proposalPlaceholders})
           ORDER BY propuesta_id, orden`,
          proposalIds,
        ),
        connection.execute<RowDataPacket[]>(
          `SELECT indicador_id, propuesta_id, nombre, valor_meta, anio_objetivo
           FROM propuesta_indicadores WHERE propuesta_id IN (${proposalPlaceholders})
           ORDER BY propuesta_id, indicador_id`,
          proposalIds,
        ),
      ])
      const actions = new Map<number, Array<{ id: number; order: number; description: string }>>()
      for (const item of actionRows[0]) {
        const proposalId = Number(item.propuesta_id)
        const entries = actions.get(proposalId) ?? []
        entries.push({ id: Number(item.accion_id), order: Number(item.orden), description: item.descripcion })
        actions.set(proposalId, entries)
      }
      const indicators = new Map<number, Array<{ id: number; name: string; target: string | null; targetYear: number | null }>>()
      for (const item of indicatorRows[0]) {
        const proposalId = Number(item.propuesta_id)
        const entries = indicators.get(proposalId) ?? []
        entries.push({
          id: Number(item.indicador_id),
          name: item.nombre,
          target: item.valor_meta as string | null,
          targetYear: item.anio_objetivo === null ? null : Number(item.anio_objetivo),
        })
        indicators.set(proposalId, entries)
      }
      for (const proposal of proposals.values()) {
        proposal.actions = actions.get(proposal.id) ?? []
        proposal.indicators = indicators.get(proposal.id) ?? []
      }
    }

    return planRows.map((plan) => ({
      id: Number(plan.plan_id),
      period: plan.periodo as string,
      pdfUrl: plan.url_pdf as string,
      pageCount: plan.total_paginas === null ? null : Number(plan.total_paginas),
      source: plan.fuente_id === null ? null : sourceFrom(plan),
      topicStats: topicStatsByPlan.get(Number(plan.plan_id)) ?? [],
      proposals: Array.from(proposals.values())
        .filter((proposal) => proposal.planId === Number(plan.plan_id))
        .map((proposal) => ({
          id: proposal.id,
          title: proposal.title,
          summary: proposal.summary,
          citation: proposal.citation,
          section: proposal.section,
          pdfStartPage: proposal.pdfStartPage,
          metaText: proposal.metaText,
          hasMeta: proposal.hasMeta,
          hasDeadline: proposal.hasDeadline,
          hasBudget: proposal.hasBudget,
          hasResponsible: proposal.hasResponsible,
          verified: proposal.verified,
          verificacion: proposal.verification,
          topics: Array.from(proposal.topics.values()),
          actions: proposal.actions,
          indicators: proposal.indicators,
        })),
    }))
  }

  async getOrganization(id: number, filters: OrganizationQuery) {
    const conditions = ['po.partido_id = ?']
    const values: (string | number)[] = [id]
    if (filters.cargo) {
      conditions.push('po.cargo = ?')
      values.push(filters.cargo)
    }
    if (filters.distritoId) {
      conditions.push('po.distrito_id = ?')
      values.push(filters.distritoId)
    }
    const [rows] = await executor().execute<RowDataPacket[]>(
      `SELECT c.candidato_id, c.nombres_completos, c.url_foto, po.cargo,
        po.estado_inscripcion,
        po.numero_lista, po.url_hoja_vida, d.distrito_id, d.nombre AS distrito_nombre
       FROM postulaciones po
       JOIN candidatos c ON c.candidato_id = po.candidato_id
       JOIN distritos_electorales d ON d.distrito_id = po.distrito_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY CASE po.cargo
           WHEN 'PRESIDENTE' THEN 1
           WHEN 'VICEPRESIDENTE_1' THEN 2
           WHEN 'VICEPRESIDENTE_2' THEN 3
           ELSE 4
         END,
         d.nombre COLLATE utf8mb4_unicode_ci, po.numero_lista, c.nombres_completos`,
      values,
    )
    return rows.map((row) => ({
      candidateId: Number(row.candidato_id),
      name: row.nombres_completos as string,
      photoUrl: row.url_foto as string | null,
      cargo: row.cargo as string,
      estadoInscripcion: row.estado_inscripcion as string,
      listNumber: Number(row.numero_lista),
      externalBiographyUrl: row.url_hoja_vida as string | null,
      district: { id: Number(row.distrito_id), name: row.distrito_nombre as string },
    }))
  }

  async listTopics() {
    const [rows] = await executor().execute<RowDataPacket[]>(
      'SELECT tema_id, dimension, nombre FROM temas ORDER BY dimension, nombre',
    )
    return rows.map((row) => ({
      id: Number(row.tema_id),
      dimension: row.dimension as string,
      name: row.nombre as string,
    }))
  }

  async listSources(filters: SourceCatalogQuery, offset: number) {
    const conditions = ['en_directorio = TRUE']
    const values: (string | number)[] = []
    if (filters.search) {
      conditions.push('(nombre LIKE ? OR subtipo LIKE ? OR descripcion_uso LIKE ?)')
      values.push(`%${filters.search}%`, `%${filters.search}%`, `%${filters.search}%`)
    }
    if (filters.category) {
      conditions.push('categoria = ?')
      values.push(filters.category)
    }
    const where = ` WHERE ${conditions.join(' AND ')}`
    const connection = executor()
    const [countRows] = await connection.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM fuentes${where}`,
      values,
    )
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT fuente_id, nombre, categoria, subtipo, descripcion_uso,
        url_principal, url_icono
       FROM fuentes${where}
       ORDER BY categoria, nombre COLLATE utf8mb4_unicode_ci, fuente_id
       LIMIT ? OFFSET ?`,
      [...values, filters.limit, offset],
    )
    return {
      data: rows.map((row) => ({
        id: Number(row.fuente_id),
        name: row.nombre as string,
        category: row.categoria as 'OFICIAL' | 'TERCIARIA',
        subtype: row.subtipo as string,
        description: row.descripcion_uso as string | null,
        url: row.url_principal as string,
        iconUrl: row.url_icono as string | null,
      })),
      total: Number(countRows[0]?.total ?? 0),
    }
  }

  async getSource(id: number) {
    const [rows] = await executor().execute<RowDataPacket[]>(
      `SELECT fuente_id AS fuente_id, nombre AS fuente_nombre, categoria AS fuente_categoria,
        subtipo AS fuente_subtipo, descripcion_uso AS fuente_descripcion_uso,
        url_principal AS fuente_url_principal, url_icono AS fuente_url_icono
       FROM fuentes WHERE fuente_id = ? AND en_directorio = TRUE LIMIT 1`,
      [id],
    )
    return rows[0] ? sourceFrom(rows[0]) : null
  }

  async getComparisonParties(ids: number[]) {
    if (!ids.length) return []
    const placeholders = ids.map(() => '?').join(', ')
    const [rows] = await executor().execute<RowDataPacket[]>(
      `SELECT partido_id, nombre_oficial, siglas, descripcion_corta, url_logo
       FROM partidos WHERE partido_id IN (${placeholders})`,
      ids,
    )
    return rows.map((row) => ({
      id: Number(row.partido_id),
      name: row.nombre_oficial as string,
      acronym: row.siglas as string | null,
      shortDescription: row.descripcion_corta as string | null,
      logoUrl: row.url_logo as string | null,
    }))
  }

  async getComparisonTopics(ids: number[]) {
    if (!ids.length) return []
    const placeholders = ids.map(() => '?').join(', ')
    const [rows] = await executor().execute<RowDataPacket[]>(
      `SELECT tema_id, dimension, nombre FROM temas WHERE tema_id IN (${placeholders})`,
      ids,
    )
    return rows.map((row) => ({
      id: Number(row.tema_id),
      dimension: row.dimension as string,
      name: row.nombre as string,
    }))
  }

  async getVerifiedProposals(partyIds: number[], topicIds?: number[]) {
    if (!partyIds.length) return []
    const partyPlaceholders = partyIds.map(() => '?').join(', ')
    const topicCondition = topicIds?.length
      ? `AND t.tema_id IN (${topicIds.map(() => '?').join(', ')})`
      : ''
    const values = topicIds?.length ? [...partyIds, ...topicIds] : partyIds
    const [rows] = await executor().execute<RowDataPacket[]>(
      `SELECT p.partido_id, p.nombre_oficial, pg.plan_id, pg.periodo,
        pg.url_pdf, pr.propuesta_id, pr.titulo_corto, pr.resumen_conciso,
        pr.cita_textual, pr.pagina_pdf_inicio, pr.meta_texto, pr.tiene_meta,
        pr.tiene_plazo, pr.tiene_presupuesto, pr.tiene_responsable,
        pr.verificacion,
        t.tema_id, t.dimension, t.nombre AS tema_nombre,
        tema_principal.tema_id AS tema_principal_id,
        tema_principal.dimension AS tema_principal_dimension,
        tema_principal.nombre AS tema_principal_nombre,
        pt.es_principal,
        COALESCE(ind.indicador_count, 0) AS indicador_count,
        f.fuente_id AS fuente_id, f.nombre AS fuente_nombre,
        f.categoria AS fuente_categoria, f.subtipo AS fuente_subtipo,
        f.descripcion_uso AS fuente_descripcion_uso,
        f.url_principal AS fuente_url_principal, f.url_icono AS fuente_url_icono
       FROM propuestas pr
       JOIN planes_gobierno pg ON pg.plan_id = pr.plan_id
       JOIN partidos p ON p.partido_id = pg.partido_id
       JOIN propuesta_tema pt ON pt.propuesta_id = pr.propuesta_id
       JOIN temas t ON t.tema_id = pt.tema_id
       LEFT JOIN propuesta_tema pt_principal
         ON pt_principal.propuesta_id = pr.propuesta_id AND pt_principal.es_principal = TRUE
       LEFT JOIN temas tema_principal ON tema_principal.tema_id = pt_principal.tema_id
       LEFT JOIN (
         SELECT propuesta_id, COUNT(*) AS indicador_count
         FROM propuesta_indicadores GROUP BY propuesta_id
       ) ind ON ind.propuesta_id = pr.propuesta_id
       LEFT JOIN fuentes f ON f.fuente_id = pg.fuente_id
       WHERE p.partido_id IN (${partyPlaceholders})
         AND pr.verificada = TRUE ${topicCondition}
       ORDER BY t.dimension, t.nombre, p.nombre_oficial, pr.propuesta_id`,
      values,
    )
    return rows.map((row) => ({
      partyId: Number(row.partido_id),
      partyName: row.nombre_oficial as string,
      planId: Number(row.plan_id),
      period: row.periodo as string,
      planUrl: row.url_pdf as string,
      proposalId: Number(row.propuesta_id),
      title: row.titulo_corto as string,
      summary: row.resumen_conciso as string,
      citation: row.cita_textual as string,
      pdfStartPage: Number(row.pagina_pdf_inicio),
      metaText: row.meta_texto as string | null,
      hasMeta: Boolean(row.tiene_meta),
      hasDeadline: Boolean(row.tiene_plazo),
      hasBudget: Boolean(row.tiene_presupuesto),
      hasResponsible: Boolean(row.tiene_responsable),
      verificacion: row.verificacion as 'AUTOMATICA' | 'HUMANA' | null,
      indicatorCount: Number(row.indicador_count),
      topicId: Number(row.tema_id),
      dimension: row.dimension as string,
      topicName: row.tema_nombre as string,
      primaryTopic: Boolean(row.es_principal),
      temaPrincipal: row.tema_principal_id === null ? null : {
        id: Number(row.tema_principal_id),
        dimension: row.tema_principal_dimension as string,
        nombre: row.tema_principal_nombre as string,
      },
      source: row.fuente_id === null ? null : sourceFrom(row),
    }))
  }

  async getComparisonProposalStats(partyIds: number[], topicIds: number[]) {
    if (!partyIds.length || !topicIds.length) return []
    const partyPlaceholders = partyIds.map(() => '?').join(', ')
    const topicPlaceholders = topicIds.map(() => '?').join(', ')
    const [rows] = await executor().execute<RowDataPacket[]>(
      `SELECT p.partido_id, t.tema_id,
        COUNT(DISTINCT pg.plan_id) AS plan_count,
        COUNT(DISTINCT CASE WHEN pt.propuesta_id IS NOT NULL THEN pr.propuesta_id END) AS total,
        COUNT(DISTINCT CASE WHEN pt.propuesta_id IS NOT NULL AND pr.verificada = TRUE THEN pr.propuesta_id END) AS verificadas,
        COUNT(DISTINCT CASE WHEN pt.propuesta_id IS NOT NULL AND pr.verificada = FALSE THEN pr.propuesta_id END) AS no_verificadas
       FROM partidos p
       CROSS JOIN temas t
       LEFT JOIN planes_gobierno pg ON pg.partido_id = p.partido_id
       LEFT JOIN propuestas pr ON pr.plan_id = pg.plan_id
       LEFT JOIN propuesta_tema pt ON pt.propuesta_id = pr.propuesta_id
         AND pt.tema_id = t.tema_id AND pt.es_principal = TRUE
       WHERE p.partido_id IN (${partyPlaceholders})
         AND t.tema_id IN (${topicPlaceholders})
       GROUP BY p.partido_id, t.tema_id`,
      [...partyIds, ...topicIds],
    )
    return rows.map((row) => ({
      partyId: Number(row.partido_id),
      topicId: Number(row.tema_id),
      planLoaded: Number(row.plan_count) > 0,
      total: Number(row.total),
      verificadas: Number(row.verificadas),
      no_verificadas: Number(row.no_verificadas),
    }))
  }
}
