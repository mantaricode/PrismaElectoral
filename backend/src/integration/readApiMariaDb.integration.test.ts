import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../app.js'
import { withRollbackTransaction } from '../db/transaction.js'
import { pool } from '../db/pool.js'

const enabled = process.env.RUN_MARIADB_INTEGRATION === 'true'

async function insertId(connection: PoolConnection, sql: string, values: (string | number | null)[] = []) {
  const [result] = await connection.execute<ResultSetHeader>(sql, values)
  return Number(result.insertId)
}

describe.skipIf(!enabled)('API de lectura integrada con MariaDB', () => {
  it('inicializa cada conexión nueva del pool con sql_mode estricto', async () => {
    if (!pool) throw new Error('RUN_MARIADB_INTEGRATION requiere DB_* configurado.')

    const connections = await Promise.all([
      pool.getConnection(),
      pool.getConnection(),
    ])
    try {
      const modes = await Promise.all(connections.map(async (connection) => {
        const [rows] = await connection.query<Array<RowDataPacket & { session_mode: string }>>(
          'SELECT @@SESSION.sql_mode AS session_mode',
        )
        return rows[0]?.session_mode
      }))
      const expected = 'STRICT_ALL_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'
      expect(modes).toEqual([expected, expected])
    } finally {
      for (const connection of connections) connection.release()
    }
  })

  it('lee filas sintéticas dentro de una transacción que siempre se revierte', async () => {
    if (!pool) throw new Error('RUN_MARIADB_INTEGRATION requiere DB_* configurado.')

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`
    const tag = `INTEGRATION-${suffix}`
    await withRollbackTransaction(async (connection) => {
      const [districtRows] = await connection.execute<RowDataPacket[]>(
        'SELECT distrito_id FROM distritos_electorales WHERE distrito_id = 1',
      )
      expect(districtRows).toHaveLength(1)

      const health = await request(app).get('/api/health')
      expect(health.status).toBe(200)
      expect(health.body).toMatchObject({ status: 'ok', database: 'connected' })

      const sourceId = await insertId(
        connection,
        'INSERT INTO fuentes (nombre, categoria, subtipo, url_principal) VALUES (?, ?, ?, ?)',
        [`${tag}-Fuente oficial`, 'OFICIAL', 'DOCUMENTO', 'https://example.test/source'],
      )
      await insertId(
        connection,
        'INSERT INTO fuentes (nombre, categoria, subtipo, url_principal) VALUES (?, ?, ?, ?)',
        [`${tag}-Fuente terciaria`, 'TERCIARIA', 'MEDIO', 'https://example.test/media'],
      )
      const partyA = await insertId(
        connection,
        `INSERT INTO partidos (
          nombre_oficial, siglas, descripcion_corta, historia_origen,
          historia_trayectoria, historia_escenario, fuente_espectro_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [`${tag} Partido A`, `${suffix.slice(-8)}A`, 'Descripción de prueba', 'Origen de prueba', 'Trayectoria de prueba', 'Escenario de prueba', sourceId],
      )
      const partyB = await insertId(
        connection,
        'INSERT INTO partidos (nombre_oficial, siglas, descripcion_corta) VALUES (?, ?, ?)',
        [`${tag} Partido B`, `${suffix.slice(-8)}B`, null],
      )
      const partyWithoutPlan = await insertId(
        connection,
        'INSERT INTO partidos (nombre_oficial, siglas, descripcion_corta) VALUES (?, ?, ?)',
        [`${tag} Sin plan`, `${suffix.slice(-8)}C`, 'Partido de prueba sin plan'],
      )
      await connection.execute(
        'INSERT INTO partido_ideologia (partido_id, orden, etiqueta) VALUES (?, ?, ?)',
        [partyA, 1, 'Etiqueta de prueba'],
      )
      await connection.execute(
        'INSERT INTO partido_directivos (partido_id, cargo, nombre, orden) VALUES (?, ?, ?, ?)',
        [partyA, 'Directivo de prueba', 'Nombre de prueba', 1],
      )
      await connection.execute(
        'INSERT INTO partido_fuente (partido_id, fuente_id, titulo, url) VALUES (?, ?, ?, ?)',
        [partyA, sourceId, 'Documento de prueba', 'https://example.test/party'],
      )

      const topicId = await insertId(
        connection,
        'INSERT INTO temas (dimension, nombre) VALUES (?, ?)',
        ['SOCIAL', `${tag} Educación`],
      )
      const presidentA = await insertId(
        connection,
        'INSERT INTO candidatos (dni, nombres_completos, url_foto) VALUES (?, ?, ?)',
        [null, `${tag} Persona A`, null],
      )
      const viceOne = await insertId(
        connection,
        'INSERT INTO candidatos (dni, nombres_completos) VALUES (?, ?)',
        [null, `${tag} Persona A1`],
      )
      const viceTwo = await insertId(
        connection,
        'INSERT INTO candidatos (dni, nombres_completos) VALUES (?, ?)',
        [null, `${tag} Persona A2`],
      )
      const presidentB = await insertId(
        connection,
        'INSERT INTO candidatos (dni, nombres_completos) VALUES (?, ?)',
        [null, `${tag} Persona B`],
      )
      const deputy = await insertId(
        connection,
        'INSERT INTO candidatos (dni, nombres_completos) VALUES (?, ?)',
        [null, `${tag} Diputada`],
      )
      const postings = [
        [presidentA, partyA, 'PRESIDENTE', 0, null],
        [viceOne, partyA, 'VICEPRESIDENTE_1', 0, null],
        [viceTwo, partyA, 'VICEPRESIDENTE_2', 0, null],
        [presidentB, partyB, 'PRESIDENTE', 0, null],
        [deputy, partyA, 'DIPUTADO', 1, 'https://example.test/cv'],
      ] as const
      for (const [candidateId, partyId, cargo, listNumber, biographyUrl] of postings) {
        await connection.execute(
          `INSERT INTO postulaciones (
            candidato_id, partido_id, cargo, distrito_id, numero_lista,
            estado_inscripcion, url_hoja_vida
          ) VALUES (?, ?, ?, 1, ?, 'INSCRITA', ?)`,
          [candidateId, partyId, cargo, listNumber, biographyUrl],
        )
      }

      await connection.execute(
        `INSERT INTO candidato_hoja_vida (candidato_id, grado_academico_maximo, fuente_id)
         VALUES (?, ?, ?)`,
        [presidentA, 'Formación declarada', sourceId],
      )
      await connection.execute(
        `INSERT INTO candidato_trayectoria (
          candidato_id, categoria, cargo_o_puesto, institucion
        ) VALUES (?, 'LABORAL', ?, ?)`,
        [presidentA, 'Puesto de prueba', 'Institución de prueba'],
      )
      await connection.execute(
        `INSERT INTO candidato_declaraciones (
          candidato_id, sentencias_penales, obligaciones_familiares, fuente_id
        ) VALUES (?, 'NO_DECLARA', 'DECLARA', ?)`,
        [presidentA, sourceId],
      )
      await connection.execute(
        `INSERT INTO casos_vinculados (
          candidato_id, fuente_id, titulo, resumen_corto, origen, estado_caso,
          fecha_publicacion, url_noticia, verificado_en
        ) VALUES (?, ?, ?, ?, 'OFICIAL', 'INVESTIGACION', '2026-01-15', ?, '2026-01-17')`,
        [presidentA, sourceId, 'Caso de prueba', 'Resumen de prueba', 'https://example.test/case'],
      )
      await connection.execute(
        `INSERT INTO videos_cobertura (
          candidato_id, fuente_id, titulo_video, youtube_id,
          fecha_publicacion, resumen_contexto
        ) VALUES (?, ?, ?, ?, '2026-01-16', ?)`,
        [presidentA, sourceId, 'Video de prueba', 'abcDE123xyz', 'Contexto de prueba'],
      )

      const planA = await insertId(
        connection,
        'INSERT INTO planes_gobierno (partido_id, periodo, url_pdf, fuente_id) VALUES (?, ?, ?, ?)',
        [partyA, '2026-2031', 'https://example.test/plan-a.pdf', sourceId],
      )
      const planB = await insertId(
        connection,
        'INSERT INTO planes_gobierno (partido_id, periodo, url_pdf) VALUES (?, ?, ?)',
        [partyB, '2026-2031', 'https://example.test/plan-b.pdf'],
      )
      const proposalId = await insertId(
        connection,
        `INSERT INTO propuestas (
          plan_id, titulo_corto, resumen_conciso, cita_textual, pagina_pdf_inicio,
          meta_texto, tiene_meta, tiene_plazo, tiene_presupuesto, tiene_responsable, verificada
        ) VALUES (?, ?, ?, ?, 12, ?, TRUE, TRUE, FALSE, TRUE, TRUE)`,
        [planA, 'Propuesta de prueba', 'Resumen conciso', 'Cita textual del documento.', 'Meta descrita'],
      )
      const unverifiedId = await insertId(
        connection,
        `INSERT INTO propuestas (
          plan_id, titulo_corto, resumen_conciso, cita_textual, pagina_pdf_inicio, verificada
        ) VALUES (?, ?, ?, ?, 13, FALSE)`,
        [planA, 'Propuesta no verificada', 'Resumen no verificado', 'Otra cita textual.'],
      )
      await connection.execute(
        'INSERT INTO propuesta_tema (propuesta_id, tema_id, es_principal) VALUES (?, ?, TRUE)',
        [proposalId, topicId],
      )
      await connection.execute(
        'INSERT INTO propuesta_tema (propuesta_id, tema_id, es_principal) VALUES (?, ?, FALSE)',
        [unverifiedId, topicId],
      )
      await connection.execute(
        'INSERT INTO propuesta_acciones (propuesta_id, orden, descripcion) VALUES (?, 1, ?)',
        [proposalId, 'Acción de prueba'],
      )
      await connection.execute(
        'INSERT INTO propuesta_indicadores (propuesta_id, nombre, valor_meta, anio_objetivo) VALUES (?, ?, ?, ?)',
        [proposalId, 'Indicador de prueba', '10', 2030],
      )
      expect(planB).toBeGreaterThan(0)

      const emptyPlan = await request(app).get(`/api/parties/${partyWithoutPlan}/plan`)
      expect(emptyPlan.status).toBe(200)
      expect(emptyPlan.body).toEqual({ plan: null, plan_cargado: false, plans: [] })

      const candidates = await request(app).get(`/api/candidates?search=${encodeURIComponent(tag)}`)
      expect(candidates.status).toBe(200)
      expect(candidates.body).toHaveLength(4)
      expect(JSON.stringify(candidates.body)).not.toContain('dni')

      const profile = await request(app).get(`/api/candidates/${presidentA}`)
      expect(profile.status).toBe(200)
      expect(profile.body).toMatchObject({
        id: presidentA,
        hojaVida: { gradoAcademicoMaximo: 'Formación declarada' },
        trayectoria: [{ cargoOPuesto: 'Puesto de prueba' }],
        declaraciones: { sentenciasPenales: 'NO_DECLARA' },
      })
      expect(profile.body.casos).toHaveLength(1)
      expect(profile.body.videos).toHaveLength(1)
      expect(profile.body).not.toHaveProperty('dni')

      const party = await request(app).get(`/api/parties/${partyA}`)
      expect(party.status).toBe(200)
      expect(party.body.history).toMatchObject({ origin: 'Origen de prueba', scenario2026: 'Escenario de prueba' })
      expect(party.body.ideology.labels).toHaveLength(1)
      expect(party.body.sources).toHaveLength(1)

      const plan = await request(app).get(`/api/parties/${partyA}/plan?dimension=SOCIAL&topicId=${topicId}`)
      expect(plan.status).toBe(200)
      expect(plan.body.plans[0].proposals).toHaveLength(2)
      expect(plan.body.plans[0].proposals[0]).toHaveProperty('actions')

      const fullOrganization = await request(app).get(`/api/parties/${partyA}/organization`)
      expect(fullOrganization.status).toBe(200)
      expect(fullOrganization.body.map((item: { cargo: string }) => item.cargo).sort()).toEqual([
        'DIPUTADO',
        'PRESIDENTE',
        'VICEPRESIDENTE_1',
        'VICEPRESIDENTE_2',
      ].sort())

      const organization = await request(app).get(`/api/parties/${partyA}/organization?cargo=DIPUTADO&distritoId=1`)
      expect(organization.status).toBe(200)
      expect(organization.body).toMatchObject([{
        candidateId: deputy,
        cargo: 'DIPUTADO',
        listNumber: 1,
        externalBiographyUrl: 'https://example.test/cv',
      }])
      expect(organization.body[0]).not.toHaveProperty('profile')

      const topics = await request(app).get('/api/topics')
      expect(topics.body).toContainEqual({ id: topicId, dimension: 'SOCIAL', name: `${tag} Educación` })
      const sources = await request(app).get(`/api/sources?category=OFICIAL&search=${encodeURIComponent(tag)}`)
      expect(sources.status).toBe(200)
      expect(sources.body.data).toHaveLength(1)

      const comparison = await request(app).post('/api/comparisons').send({
        partyIds: [partyA, partyB],
        topicIds: [topicId],
      })
      expect(comparison.status).toBe(200)
      expect(comparison.body.topics[0].parties[0].concretion).toEqual({
        proposalCount: 1,
        withMeta: 1,
        withDeadline: 1,
        withBudget: 0,
        withIndicators: 1,
      })
      expect(comparison.body.topics[1]).toBeUndefined()
      expect(comparison.body.topics[0].parties[0].proposals[0].pdfStartPage).toBe(12)
      expect(comparison.body.topics[0].parties[1].concretion.proposalCount).toBe(0)

      const invalid = await request(app).get(`/api/parties/${partyA}/plan?dimension=INVALIDA`)
      expect(invalid.status).toBe(400)
    })

    const [remainingRows] = await pool.execute<RowDataPacket[]>(
      'SELECT COUNT(*) AS total FROM partidos WHERE nombre_oficial LIKE ?',
      [`${tag}%`],
    )
    expect(Number(remainingRows[0]?.total)).toBe(0)
  })
})
