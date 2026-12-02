import type { RowDataPacket } from 'mysql2'
import { pool } from '../db/pool.js'
import { AppError } from '../errors.js'

function db() {
  if (!pool) throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'El catálogo no está disponible porque la base de datos no está configurada.')
  return pool
}

export function normalizePresidentialOffice(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function isPresidentialOffice(value: string): boolean {
  const normalized = normalizePresidentialOffice(value)
  return normalized === 'presidente de la republica'
    || normalized === 'presidencia de la republica'
    || normalized === 'presidente'
    || normalized === 'presidencia'
}

function sourceFrom(row: RowDataPacket, prefix = '') {
  const field = (name: string) => row[`${prefix}${name}`]
  return {
    id: Number(field('id')),
    title: field('titulo') as string,
    issuingOrganization: field('entidad_emisora') as string | null,
    publishedAt: field('fecha_publicacion') as string | null,
    url: field('url_original') as string | null,
    sourceType: field('tipo_documento') as string,
  }
}

const sourceColumns = `f.id, f.titulo, f.entidad_emisora, f.fecha_publicacion, f.url_original, f.tipo_documento`
const evidenceSourceColumns = `f.id AS fuente_id, f.titulo AS fuente_titulo, f.entidad_emisora,
  f.fecha_publicacion, f.url_original, f.tipo_documento AS fuente_tipo_documento`

type ProposalAction = { id: number; description: string; order: number }
type PlanSource = ReturnType<typeof sourceFrom> & {
  documentRole: string; isPrimary: boolean; observations: string | null
}
type ProposalIndicator = {
  id: number; name: string; description: string | null; baselineValue: string | number | null
  targetValue: string | number | null; unit: string | null; baselineYear: number | null
  targetYear: number | null; textualTarget: string | null
}

export class CandidateRepository {
  private presidentialCandidacyWhere(extra = '') {
    const where = `
      c.activo = 1
      AND ca.estado_inscripcion NOT IN ('EXCLUIDA', 'RETIRADA')
      AND LOWER(TRIM(ca.cargo_postulado)) = 'presidente de la republica'
      AND e.tipo_eleccion = 'GENERAL'
      AND YEAR(e.fecha_votacion) = 2026
    `
    return extra ? `${where} AND ${extra}` : where
  }

  async listPresidential(search?: string) {
    const values: string[] = []
    let extra = ''
    if (search?.trim()) {
      extra = 'c.nombre_completo LIKE ?'
      values.push(`%${search.trim()}%`)
    }
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT ca.id, c.id AS persona_id, c.nombre_completo, c.biografia, c.fotografia_url,
        ca.cargo_postulado, ca.estado_inscripcion, e.id AS eleccion_id, e.nombre AS eleccion_nombre,
        p.id AS partido_id, p.nombre AS partido_nombre, p.descripcion AS partido_descripcion
       FROM candidaturas ca
       JOIN candidatos c ON c.id = ca.candidato_id
       JOIN elecciones e ON e.id = ca.eleccion_id
       JOIN partidos_politicos p ON p.id = ca.partido_id
       WHERE ${this.presidentialCandidacyWhere(extra)}
       ORDER BY c.nombre_completo`,
      values,
    )
    const candidates = new Map<number, ReturnType<CandidateRepository['candidacyFrom']>>()
    for (const row of rows) {
      const candidacy = this.candidacyFrom(row)
      if (!candidates.has(candidacy.personId)) candidates.set(candidacy.personId, candidacy)
    }
    return Array.from(candidates.values())
  }

  async findPresidentialById(id: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT ca.id, c.id AS persona_id, c.nombre_completo, c.biografia, c.fotografia_url,
        ca.cargo_postulado, ca.estado_inscripcion, e.id AS eleccion_id, e.nombre AS eleccion_nombre,
        p.id AS partido_id, p.nombre AS partido_nombre, p.descripcion AS partido_descripcion
       FROM candidaturas ca
       JOIN candidatos c ON c.id = ca.candidato_id
       JOIN elecciones e ON e.id = ca.eleccion_id
       JOIN partidos_politicos p ON p.id = ca.partido_id
       WHERE ${this.presidentialCandidacyWhere('ca.id = ?')}
       LIMIT 1`,
      [id],
    )
    return rows[0] ? this.candidacyFrom(rows[0]) : null
  }

  async list(search?: string) {
    const values: string[] = []
    let where = "c.activo = 1 AND ca.estado_inscripcion NOT IN ('EXCLUIDA', 'RETIRADA')"
    if (search?.trim()) {
      where += ' AND c.nombre_completo LIKE ?'
      values.push(`%${search.trim()}%`)
    }
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT ca.id, c.id AS persona_id, c.nombre_completo, c.biografia, c.fotografia_url,
        ca.cargo_postulado, ca.estado_inscripcion, e.id AS eleccion_id, e.nombre AS eleccion_nombre,
        p.id AS partido_id, p.nombre AS partido_nombre, p.descripcion AS partido_descripcion
       FROM candidaturas ca
       JOIN candidatos c ON c.id = ca.candidato_id
       JOIN elecciones e ON e.id = ca.eleccion_id
       JOIN partidos_politicos p ON p.id = ca.partido_id
       WHERE ${where}
       ORDER BY e.fecha_votacion DESC, c.nombre_completo, ca.cargo_postulado`,
      values,
    )
    return rows.map((row) => this.candidacyFrom(row))
  }

  async findById(id: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT ca.id, c.id AS persona_id, c.nombre_completo, c.biografia, c.fotografia_url,
        ca.cargo_postulado, ca.estado_inscripcion, e.id AS eleccion_id, e.nombre AS eleccion_nombre,
        p.id AS partido_id, p.nombre AS partido_nombre, p.descripcion AS partido_descripcion
       FROM candidaturas ca
       JOIN candidatos c ON c.id = ca.candidato_id
       JOIN elecciones e ON e.id = ca.eleccion_id
       JOIN partidos_politicos p ON p.id = ca.partido_id
       WHERE ca.id = ? AND c.activo = 1
         AND ca.estado_inscripcion NOT IN ('EXCLUIDA', 'RETIRADA')
       LIMIT 1`,
      [id],
    )
    return rows[0] ? this.candidacyFrom(rows[0]) : null
  }

  private candidacyFrom(row: RowDataPacket) {
    return {
      id: Number(row.id),
      personId: Number(row.persona_id),
      fullName: row.nombre_completo as string,
      biography: row.biografia as string | null,
      photoUrl: row.fotografia_url as string | null,
      cargoPostulado: row.cargo_postulado as string,
      estadoInscripcion: row.estado_inscripcion as string,
      election: { id: Number(row.eleccion_id), name: row.eleccion_nombre as string },
      party: {
        id: Number(row.partido_id), name: row.partido_nombre as string,
        description: row.partido_descripcion as string | null, sources: [] as object[],
      },
    }
  }

  async getPlans(candidacyId: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT pg.id AS plan_id, pg.titulo, pg.descripcion, pg.periodo, pg.version_documento,
        pf.rol_documental, pf.es_fuente_principal, pf.observaciones AS plan_source_observations,
        ${evidenceSourceColumns}
       FROM candidaturas ca
       JOIN planes_gobierno pg ON pg.eleccion_id = ca.eleccion_id AND pg.partido_id = ca.partido_id
       LEFT JOIN plan_fuente pf ON pf.plan_id = pg.id
       LEFT JOIN fuentes f ON f.id = pf.fuente_id
       WHERE ca.id = ?
       ORDER BY pg.id, pf.es_fuente_principal DESC, f.titulo`,
      [candidacyId],
    )
    const plans = new Map<number, { id: number; title: string; description: string | null; period: string | null; version: string; sources: PlanSource[] }>()
    for (const row of rows) {
      const id = Number(row.plan_id)
      let plan = plans.get(id)
      if (!plan) {
        plan = { id, title: row.titulo, description: row.descripcion, period: row.periodo, version: row.version_documento, sources: [] }
        plans.set(id, plan)
      }
      if (row.fuente_id) plan.sources.push({
        ...sourceFrom(row, 'fuente_'),
        documentRole: row.rol_documental,
        isPrimary: Boolean(row.es_fuente_principal),
        observations: row.plan_source_observations,
      })
    }
    return Array.from(plans.values())
  }

  async getCandidateEvidence(candidacyId: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT ce.id, ce.dato_respaldado, ce.extracto_literal, ce.pagina_pdf_inicio,
        ce.pagina_pdf_fin, ce.pagina_impresa_inicio, ce.pagina_impresa_fin,
        ce.estado_verificacion, ce.es_evidencia_principal, ${evidenceSourceColumns}
       FROM candidaturas ca
       JOIN candidato_evidencia ce ON ce.candidato_id = ca.candidato_id
       JOIN fuentes f ON f.id = ce.fuente_id
       WHERE ca.id = ? ORDER BY ce.dato_respaldado, ce.es_evidencia_principal DESC, ce.id`,
      [candidacyId],
    )
    return rows.map((row) => ({
      id: Number(row.id),
      supportedData: row.dato_respaldado as string,
      excerpt: row.extracto_literal as string,
      pdfStartPage: row.pagina_pdf_inicio === null ? null : Number(row.pagina_pdf_inicio),
      pdfEndPage: row.pagina_pdf_fin === null ? null : Number(row.pagina_pdf_fin),
      printedStartPage: row.pagina_impresa_inicio as string | null,
      printedEndPage: row.pagina_impresa_fin as string | null,
      verificationStatus: row.estado_verificacion as string,
      isPrimary: Boolean(row.es_evidencia_principal),
      source: sourceFrom(row, 'fuente_'),
    }))
  }

  async getCandidateSources(candidacyId: number) {
    const evidence = await this.getCandidateEvidence(candidacyId)
    return Array.from(new Map(evidence.map(({ source }) => [source.id, source])).values())
  }

  async getPartyEvidence(partyId: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT pe.id, pe.dato_respaldado, pe.extracto_literal, pe.pagina_pdf_inicio,
        pe.pagina_pdf_fin, pe.pagina_impresa_inicio, pe.pagina_impresa_fin,
        pe.estado_verificacion, pe.es_evidencia_principal, ${evidenceSourceColumns}
       FROM partido_evidencia pe
       JOIN fuentes f ON f.id = pe.fuente_id
       WHERE pe.partido_id = ? ORDER BY pe.dato_respaldado, pe.es_evidencia_principal DESC, pe.id`,
      [partyId],
    )
    return rows.map((row) => ({
      id: Number(row.id),
      supportedData: row.dato_respaldado as string,
      excerpt: row.extracto_literal as string,
      pdfStartPage: row.pagina_pdf_inicio === null ? null : Number(row.pagina_pdf_inicio),
      pdfEndPage: row.pagina_pdf_fin === null ? null : Number(row.pagina_pdf_fin),
      printedStartPage: row.pagina_impresa_inicio as string | null,
      printedEndPage: row.pagina_impresa_fin as string | null,
      verificationStatus: row.estado_verificacion as string,
      isPrimary: Boolean(row.es_evidencia_principal),
      source: sourceFrom(row, 'fuente_'),
    }))
  }

  async getPartySources(partyId: number) {
    const evidence = await this.getPartyEvidence(partyId)
    return Array.from(new Map(evidence.map(({ source }) => [source.id, source])).values())
  }

  async getProposals(candidacyIds: number[], topicIds?: number[]) {
    if (!candidacyIds.length) return []
    const candidacyPlaceholders = candidacyIds.map(() => '?').join(',')
    const topicJoin = topicIds?.length
      ? `INNER JOIN propuesta_tema pt ON pt.propuesta_id = pr.id AND pt.tema_id IN (${topicIds.map(() => '?').join(',')})
         INNER JOIN temas t ON t.id = pt.tema_id AND t.activo = 1`
      : `LEFT JOIN propuesta_tema pt ON pt.propuesta_id = pr.id
         LEFT JOIN temas t ON t.id = pt.tema_id AND t.activo = 1`
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT DISTINCT ca.id AS candidatura_id, c.nombre_completo, ca.cargo_postulado,
        e.nombre AS eleccion_nombre, p.nombre AS partido_nombre, pr.id, pr.codigo, pr.titulo,
        pr.resumen, pr.objetivo, pr.poblacion_objetivo, pr.alcance_territorial,
        pr.plazo_general, t.id AS tema_id, t.nombre AS tema_nombre,
        pt.es_principal AS tema_es_principal,
        pe.id AS evidencia_id, pe.extracto_literal AS evidencia_extracto, pe.rol_evidencia,
        pe.pagina_pdf_inicio, pe.pagina_pdf_fin, pe.pagina_impresa_inicio, pe.pagina_impresa_fin,
        ${evidenceSourceColumns}
       FROM candidaturas ca
       JOIN candidatos c ON c.id = ca.candidato_id
       JOIN elecciones e ON e.id = ca.eleccion_id
       JOIN partidos_politicos p ON p.id = ca.partido_id
       JOIN planes_gobierno pg ON pg.eleccion_id = ca.eleccion_id AND pg.partido_id = ca.partido_id
       JOIN propuestas pr ON pr.plan_id = pg.id
       ${topicJoin}
       LEFT JOIN propuesta_evidencia pe ON pe.propuesta_id = pr.id
       LEFT JOIN fuentes f ON f.id = pe.fuente_id
       WHERE ca.id IN (${candidacyPlaceholders})
         AND pr.verificada = TRUE
       ORDER BY ca.id, pr.id`,
      topicIds?.length ? [...topicIds, ...candidacyIds] : candidacyIds,
    )
    const proposals = new Map<string, {
      id: number; candidacyId: number; candidateName: string; partyName: string
      electionName: string; cargoPostulado: string; code: string; title: string; description: string
      objective: string | null; targetPopulation: string | null; territorialScope: string | null
      generalTimeline: string | null; topics: Map<number, { id: number; name: string; isPrimary: boolean }>
      sources: Map<number, ReturnType<typeof sourceFrom>>
      evidence: Map<number, {
        id: number; excerpt: string; role: string; pdfStartPage: number | null; pdfEndPage: number | null
        printedStartPage: string | null; printedEndPage: string | null; source: ReturnType<typeof sourceFrom>
      }>
    }>()
    for (const row of rows) {
      const id = Number(row.id)
      const candidacyId = Number(row.candidatura_id)
      const key = `${candidacyId}:${id}`
      let proposal = proposals.get(key)
      if (!proposal) {
        proposal = {
          id, candidacyId, candidateName: row.nombre_completo, partyName: row.partido_nombre,
          electionName: row.eleccion_nombre, cargoPostulado: row.cargo_postulado,
          code: row.codigo, title: row.titulo, description: row.resumen, objective: row.objetivo,
          targetPopulation: row.poblacion_objetivo, territorialScope: row.alcance_territorial,
          generalTimeline: row.plazo_general,
          topics: new Map(), sources: new Map(), evidence: new Map(),
        }
        proposals.set(key, proposal)
      }
      if (row.tema_id) proposal.topics.set(Number(row.tema_id), {
        id: Number(row.tema_id), name: row.tema_nombre, isPrimary: Boolean(row.tema_es_principal),
      })
      if (row.fuente_id) {
        const source = sourceFrom(row, 'fuente_')
        proposal.sources.set(source.id, source)
        if (row.evidencia_id) proposal.evidence.set(Number(row.evidencia_id), {
          id: Number(row.evidencia_id),
          excerpt: row.evidencia_extracto,
          role: row.rol_evidencia,
          pdfStartPage: row.pagina_pdf_inicio === null ? null : Number(row.pagina_pdf_inicio),
          pdfEndPage: row.pagina_pdf_fin === null ? null : Number(row.pagina_pdf_fin),
          printedStartPage: row.pagina_impresa_inicio,
          printedEndPage: row.pagina_impresa_fin,
          source,
        })
      }
    }
    const proposalList = Array.from(proposals.values())
    const proposalIds = Array.from(new Set(proposalList.map(({ id }) => id)))
    if (!proposalIds.length) return []
    const proposalIdPlaceholders = proposalIds.map(() => '?').join(',')
    const [actionRows, indicatorRows] = await Promise.all([
      db().execute<RowDataPacket[]>(
        `SELECT id, propuesta_id, descripcion, orden FROM propuesta_acciones
         WHERE propuesta_id IN (${proposalIdPlaceholders}) ORDER BY propuesta_id, orden`,
        proposalIds,
      ),
      db().execute<RowDataPacket[]>(
        `SELECT id, propuesta_id, nombre, descripcion, valor_base, valor_objetivo,
          unidad_medida, anio_base, anio_objetivo, meta_textual
         FROM propuesta_indicadores WHERE propuesta_id IN (${proposalIdPlaceholders})
         ORDER BY propuesta_id, id`,
        proposalIds,
      ),
    ])
    const actions = new Map<number, ProposalAction[]>()
    for (const row of actionRows[0]) {
      const proposalId = Number(row.propuesta_id)
      const items = actions.get(proposalId) ?? []
      items.push({ id: Number(row.id), description: row.descripcion, order: Number(row.orden) })
      actions.set(proposalId, items)
    }
    const indicators = new Map<number, ProposalIndicator[]>()
    for (const row of indicatorRows[0]) {
      const proposalId = Number(row.propuesta_id)
      const items = indicators.get(proposalId) ?? []
      items.push({
        id: Number(row.id), name: row.nombre, description: row.descripcion,
        baselineValue: row.valor_base as string | number | null,
        targetValue: row.valor_objetivo as string | number | null,
        unit: row.unidad_medida as string | null,
        baselineYear: row.anio_base === null ? null : Number(row.anio_base),
        targetYear: row.anio_objetivo === null ? null : Number(row.anio_objetivo),
        textualTarget: row.meta_textual,
      })
      indicators.set(proposalId, items)
    }
    return proposalList.map((proposal) => ({
      ...proposal,
      topics: Array.from(proposal.topics.values()),
      sources: Array.from(proposal.sources.values()),
      evidence: Array.from(proposal.evidence.values()),
      actions: actions.get(proposal.id) ?? [],
      indicators: indicators.get(proposal.id) ?? [],
    }))
  }

  async getAntecedents(candidacyId: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT a.id, a.titulo, a.descripcion, a.tipo_antecedente, a.estado_juridico,
        a.fecha_hecho, a.fecha_registro, a.fecha_corte_estado,
        ae.id AS evidencia_id, ae.extracto_literal AS evidencia_extracto, ae.rol_evidencia,
        ae.pagina_pdf_inicio, ae.pagina_pdf_fin, ae.pagina_impresa_inicio, ae.pagina_impresa_fin,
        ${evidenceSourceColumns}
       FROM candidaturas ca
       JOIN antecedentes a ON a.candidato_id = ca.candidato_id
       LEFT JOIN antecedente_evidencia ae ON ae.antecedente_id = a.id
       LEFT JOIN fuentes f ON f.id = ae.fuente_id
       WHERE ca.id = ? ORDER BY a.fecha_hecho, a.id`,
      [candidacyId],
    )
    const entries = new Map<number, {
      id: number; title: string; description: string; eventDate: string | null; recordDate: string | null
      statusCutoffDate: string | null; recordType: string; legalStatus: string | null
      sources: Map<number, ReturnType<typeof sourceFrom>>
      evidence: Map<number, {
        id: number; excerpt: string; role: string; pdfStartPage: number | null; pdfEndPage: number | null
        printedStartPage: string | null; printedEndPage: string | null; source: ReturnType<typeof sourceFrom>
      }>
    }>()
    for (const row of rows) {
      const id = Number(row.id)
      let entry = entries.get(id)
      if (!entry) {
        entry = {
          id, title: row.titulo, description: row.descripcion, eventDate: row.fecha_hecho,
          recordDate: row.fecha_registro, statusCutoffDate: row.fecha_corte_estado,
          recordType: row.tipo_antecedente, legalStatus: row.estado_juridico, sources: new Map(), evidence: new Map(),
        }
        entries.set(id, entry)
      }
      if (row.fuente_id) {
        const source = sourceFrom(row, 'fuente_')
        entry.sources.set(source.id, source)
        if (row.evidencia_id) entry.evidence.set(Number(row.evidencia_id), {
          id: Number(row.evidencia_id), excerpt: row.evidencia_extracto, role: row.rol_evidencia,
          pdfStartPage: row.pagina_pdf_inicio === null ? null : Number(row.pagina_pdf_inicio),
          pdfEndPage: row.pagina_pdf_fin === null ? null : Number(row.pagina_pdf_fin),
          printedStartPage: row.pagina_impresa_inicio,
          printedEndPage: row.pagina_impresa_fin,
          source,
        })
      }
    }
    return Array.from(entries.values()).map((entry) => ({
      ...entry, sources: Array.from(entry.sources.values()), evidence: Array.from(entry.evidence.values()),
    }))
  }

  async getConflicts(candidacyId: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT DISTINCT cd.id, cd.propuesta_id, cd.antecedente_id, cd.candidato_id, cd.partido_id,
        cd.plan_id, cd.tipo_conflicto, cd.descripcion_conflicto, cd.estado,
        cd.criterio_resolucion, cd.resuelto_en, cd.creado_en, cd.actualizado_en,
        cfs.id AS conflicto_fuente_id, cfs.pagina_pdf, cfs.extracto_literal AS fuente_extracto,
        cfs.papel_en_conflicto, cfs.observaciones AS fuente_observaciones,
        ${evidenceSourceColumns}
       FROM candidaturas ca
       JOIN conflictos_documentales cd ON (
         cd.candidato_id = ca.candidato_id
         OR cd.partido_id = ca.partido_id
         OR cd.plan_id IN (
           SELECT pg.id FROM planes_gobierno pg
           WHERE pg.eleccion_id = ca.eleccion_id AND pg.partido_id = ca.partido_id
         )
         OR cd.propuesta_id IN (
           SELECT pr.id FROM planes_gobierno pg
           JOIN propuestas pr ON pr.plan_id = pg.id
           WHERE pg.eleccion_id = ca.eleccion_id AND pg.partido_id = ca.partido_id
         )
         OR cd.antecedente_id IN (
           SELECT a.id FROM antecedentes a WHERE a.candidato_id = ca.candidato_id
         )
       )
       LEFT JOIN conflicto_fuente cfs ON cfs.conflicto_id = cd.id
       LEFT JOIN fuentes f ON f.id = cfs.fuente_id
       WHERE ca.id = ?
       ORDER BY cd.id, cfs.id`,
      [candidacyId],
    )
    const conflicts = new Map<number, {
      id: number; proposalId: number | null; antecedentId: number | null; candidateId: number | null
      partyId: number | null; planId: number | null; type: string; description: string; state: string
      resolutionCriteria: string | null; resolvedAt: string | null
      sources: Map<string, {
        id: number; page: number | null; excerpt: string | null; role: string
        observations: string | null; source: ReturnType<typeof sourceFrom>
      }>
    }>()
    for (const row of rows) {
      const id = Number(row.id)
      let conflict = conflicts.get(id)
      if (!conflict) {
        conflict = {
          id,
          proposalId: row.propuesta_id === null ? null : Number(row.propuesta_id),
          antecedentId: row.antecedente_id === null ? null : Number(row.antecedente_id),
          candidateId: row.candidato_id === null ? null : Number(row.candidato_id),
          partyId: row.partido_id === null ? null : Number(row.partido_id),
          planId: row.plan_id === null ? null : Number(row.plan_id),
          type: row.tipo_conflicto, description: row.descripcion_conflicto, state: row.estado,
          resolutionCriteria: row.criterio_resolucion, resolvedAt: row.resuelto_en, sources: new Map(),
        }
        conflicts.set(id, conflict)
      }
      if (row.conflicto_fuente_id && row.fuente_id) {
        const page = row.pagina_pdf === null ? null : Number(row.pagina_pdf)
        const source = sourceFrom(row, 'fuente_')
        conflict.sources.set(`${source.id}:${page ?? ''}`, {
          id: Number(row.conflicto_fuente_id), page, excerpt: row.fuente_extracto,
          role: row.papel_en_conflicto, observations: row.fuente_observaciones, source,
        })
      }
    }
    return Array.from(conflicts.values()).map((conflict) => ({
      ...conflict, sources: Array.from(conflict.sources.values()),
    }))
  }

  async getTopics() {
    const [rows] = await db().execute<RowDataPacket[]>(
      'SELECT id, nombre FROM temas WHERE activo = 1 ORDER BY nombre',
    )
    return rows.map((row) => ({ id: Number(row.id), name: row.nombre as string }))
  }

  async getSource(id: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      `SELECT f.id, f.titulo, f.entidad_emisora, f.fecha_publicacion, f.url_original, f.tipo_documento,
        f.naturaleza, f.estado_verificacion, f.numero_paginas, f.observaciones
       FROM fuentes f WHERE f.id = ? LIMIT 1`,
      [id],
    )
    const row = rows[0]
    return row ? {
      ...sourceFrom(row),
      nature: row.naturaleza as string,
      verificationStatus: row.estado_verificacion as string,
      pageCount: row.numero_paginas === null ? null : Number(row.numero_paginas),
      observations: row.observaciones as string | null,
    } : null
  }

  async getParty(id: number) {
    const [rows] = await db().execute<RowDataPacket[]>(
      'SELECT id, nombre, siglas, descripcion, sitio_web, logo_url, estado_registro, activo FROM partidos_politicos WHERE id = ? LIMIT 1',
      [id],
    )
    const row = rows[0]
    return row ? {
      id: Number(row.id), name: row.nombre as string, acronym: row.siglas as string | null,
      description: row.descripcion as string | null, website: row.sitio_web as string | null,
      logoUrl: row.logo_url as string | null, registrationStatus: row.estado_registro as string,
      active: Boolean(row.activo),
    } : null
  }
}
