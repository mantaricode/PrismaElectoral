import { describe, expect, it, vi } from 'vitest'
import { runCorpusMode } from './runCorpusMode.js'
import { simulateImport } from './corpusImporterV2.js'
import {
  collectionSchemas,
  collectionsForScope,
  validateCorpusData,
  type CollectionName,
} from './v2Schemas.js'
import { topicCatalog } from './topicCatalog.js'

function emptyCorpus() {
  const raw: Record<string, unknown> = {}
  for (const name of Object.keys(collectionSchemas) as CollectionName[]) raw[name] = []
  raw.temas = topicCatalog.map((topic) => ({ ...topic }))
  return raw
}

function formulaCorpus(verificado = false) {
  const raw = emptyCorpus()
  raw.partidos = [{ externalId: 'partido:uno', nombre_oficial: 'Partido de prueba' }]
  raw.candidatos = [{
    externalId: 'candidato:formula-uno',
    nombres_completos: 'Persona de prueba',
    verificado,
  }]
  raw.postulaciones = [{
    externalId: 'postulacion:formula-uno',
    candidato_ref: 'candidato:formula-uno',
    partido_ref: 'partido:uno',
    cargo: 'PRESIDENTE',
    distrito_ref: 'distrito:nivel-nacional',
    numero_lista: 0,
  }]
  return raw
}

function simulatedDryRun(data: Parameters<typeof simulateImport>[0]) {
  return {
    ...simulateImport(data),
    uniqueConstraintsChecked: 0,
    uniqueConflicts: [],
  }
}

describe('esquemas e importación del corpus nuevo', () => {
  it('valida una colección vacía por cada tabla del esquema', () => {
    const parsed = validateCorpusData(emptyCorpus())

    expect(parsed.errors).toEqual([])
    expect(Object.keys(collectionSchemas)).toHaveLength(19)
    expect(Object.keys(parsed.data)).toHaveLength(19)
  })

  it('valida solo colecciones de planes cuando se selecciona ese alcance', () => {
    const raw = emptyCorpus()
    raw.candidatos = 'json de personas inválido'
    raw.candidato_hoja_vida = [{ registro_malformado: true }]

    const scoped = validateCorpusData(raw, 'planes')
    const full = validateCorpusData(raw)

    expect(scoped.errors).toEqual([])
    expect(scoped.data.candidatos).toEqual([])
    expect(scoped.data.candidato_hoja_vida).toEqual([])
    expect(full.errors.some((error) => error.startsWith('candidatos.json'))).toBe(true)
    expect(full.errors.some((error) => error.startsWith('candidato_hoja_vida.json'))).toBe(true)
  })

  it('limita el alcance candidatos exactamente a sus cinco colecciones', () => {
    const raw = emptyCorpus()
    raw.fuentes = 'no cargar esta colección'
    raw.partidos = [{ registro_malformado: true }]
    raw.candidatos = [{
      externalId: 'candidato:uno',
      nombres_completos: 'Persona de prueba',
      verificado: true,
    }]

    const result = validateCorpusData(raw, 'candidatos')

    expect(collectionsForScope('candidatos')).toEqual([
      'candidatos',
      'postulaciones',
      'candidato_hoja_vida',
      'candidato_trayectoria',
      'candidato_declaraciones',
    ])
    expect(result.errors).toEqual([])
    expect(result.data.partidos).toEqual([])
  })

  it('limita el alcance listas a distritos, candidatos y postulaciones', () => {
    const raw = emptyCorpus()
    raw.candidatos = [{
      externalId: 'candidato:uno',
      nombres_completos: 'Persona de prueba',
      verificado: true,
    }]
    raw.distritos_electorales = [{
      externalId: 'distrito:nivel-nacional',
      nombre: 'Nivel Nacional',
    }]
    raw.postulaciones = [{
      externalId: 'postulacion:formula-uno',
      candidato_ref: 'candidato:uno',
      partido_ref: 'partido:uno',
      cargo: 'PRESIDENTE',
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 0,
    }]
    raw.candidato_hoja_vida = 'no cargar esta colección'

    const result = validateCorpusData(raw, 'listas')

    expect(collectionsForScope('listas')).toEqual([
      'distritos_electorales',
      'candidatos',
      'postulaciones',
    ])
    expect(result.errors).toEqual([])
    expect(result.data.candidato_hoja_vida).toEqual([])
  })

  it('trunca campos VARCHAR antes de validar y convierte RENUNCIA en RETIRADA', () => {
    const raw = emptyCorpus()
    const longUrl = `https://example.test/${'x'.repeat(600)}`
    raw.candidatos = [{
      externalId: 'candidato:truncado',
      nombres_completos: 'N'.repeat(190),
      url_foto: longUrl,
      verificado: true,
    }]
    raw.postulaciones = [{
      externalId: 'postulacion:truncada',
      candidato_ref: 'candidato:truncado',
      partido_ref: 'partido:uno',
      cargo: 'PRESIDENTE',
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 0,
      estado_inscripcion: 'RENUNCIA',
      url_hoja_vida: longUrl,
    }]
    raw.candidato_hoja_vida = [{
      externalId: 'hoja-vida:truncada',
      candidato_ref: 'candidato:truncado',
      lugar_nacimiento: 'L'.repeat(130),
      grado_academico_maximo: 'G'.repeat(210),
      educacion_tecnica: 'T'.repeat(210),
      estudios_posgrado: 'P'.repeat(210),
      acciones_empresas: 'A'.repeat(260),
    }]
    raw.candidato_trayectoria = [{
      externalId: 'trayectoria:truncada',
      candidato_ref: 'candidato:truncado',
      categoria: 'LABORAL',
      cargo_o_puesto: 'C'.repeat(190),
      institucion: 'I'.repeat(190),
      nota: 'O'.repeat(210),
    }]
    raw.candidato_declaraciones = [{
      externalId: 'declaraciones:truncadas',
      candidato_ref: 'candidato:truncado',
      sentencias_penales: 'SI_DECLARA',
      obligaciones_familiares: 'SI_DECLARA',
      detalle_sentencias: 'S'.repeat(260),
      detalle_obligaciones: 'D'.repeat(260),
      anotaciones_jee: 'J'.repeat(260),
      observaciones_patrimonio: 'R'.repeat(260),
    }]

    const result = validateCorpusData(raw, 'candidatos')
    const records = result.data
    const truncated = [
      [records.candidatos[0]?.nombres_completos, 180],
      [records.candidatos[0]?.url_foto, 300],
      [records.postulaciones[0]?.url_hoja_vida, 500],
      [records.candidato_hoja_vida[0]?.lugar_nacimiento, 120],
      [records.candidato_hoja_vida[0]?.grado_academico_maximo, 200],
      [records.candidato_hoja_vida[0]?.educacion_tecnica, 200],
      [records.candidato_hoja_vida[0]?.estudios_posgrado, 200],
      [records.candidato_hoja_vida[0]?.acciones_empresas, 250],
      [records.candidato_trayectoria[0]?.cargo_o_puesto, 180],
      [records.candidato_trayectoria[0]?.institucion, 180],
      [records.candidato_trayectoria[0]?.nota, 200],
      [records.candidato_declaraciones[0]?.detalle_sentencias, 250],
      [records.candidato_declaraciones[0]?.detalle_obligaciones, 250],
      [records.candidato_declaraciones[0]?.anotaciones_jee, 250],
      [records.candidato_declaraciones[0]?.observaciones_patrimonio, 250],
    ] as const

    expect(result.errors).toEqual([])
    expect(truncated).toHaveLength(15)
    for (const [value, maxLength] of truncated) {
      expect(Array.from(String(value))).toHaveLength(maxLength)
      expect(value).toMatch(/\.\.\.$/u)
    }
    expect(records.postulaciones[0]?.estado_inscripcion).toBe('RETIRADA')
    expect(records.candidato_declaraciones[0]?.sentencias_penales).toBe('DECLARA')
    expect(records.candidato_declaraciones[0]?.obligaciones_familiares).toBe('DECLARA')
    expect(result.truncations).toHaveLength(15)
    expect(result.normalizations).toEqual([
      {
        collection: 'postulaciones',
        recordIndex: 1,
        field: 'estado_inscripcion',
        from: 'RENUNCIA',
        to: 'RETIRADA',
      },
      {
        collection: 'candidato_declaraciones',
        recordIndex: 1,
        field: 'sentencias_penales',
        from: 'SI_DECLARA',
        to: 'DECLARA',
      },
      {
        collection: 'candidato_declaraciones',
        recordIndex: 1,
        field: 'obligaciones_familiares',
        from: 'SI_DECLARA',
        to: 'DECLARA',
      },
    ])
  })

  it('acepta URL HTTP(S), rutas locales de logo y null', () => {
    const partySchema = collectionSchemas.partidos
    for (const url_logo of [
      'http://example.test/logo.png',
      'https://example.test/logo.png',
      '/logos/partidos/sicreo.jpg',
      null,
    ]) {
      expect(partySchema.safeParse([{
        externalId: 'partido:prueba',
        nombre_oficial: 'Partido de prueba',
        url_logo,
      }]).success).toBe(true)
    }

    for (const url_logo of ['logos/partidos/sicreo.jpg', '//example.test/logo.jpg', 'ftp://example.test/logo.png']) {
      expect(partySchema.safeParse([{
        externalId: 'partido:prueba',
        nombre_oficial: 'Partido de prueba',
        url_logo,
      }]).success).toBe(false)
    }
  })

  it('solo acepta la lista completa y canónica de temas fijos', () => {
    expect(collectionSchemas.temas.safeParse(topicCatalog).success).toBe(true)
    expect(collectionSchemas.temas.safeParse([
      ...topicCatalog.slice(0, -1),
      {
        externalId: 'tema:inventado',
        dimension: 'SOCIAL',
        nombre: 'Tema nuevo',
      },
    ]).success).toBe(false)
    expect(collectionSchemas.temas.safeParse(topicCatalog.slice(0, -1)).success).toBe(false)
  })

  it('rechaza relaciones a temas que no pertenecen al catálogo', () => {
    const result = collectionSchemas.propuesta_tema.safeParse([{
      externalId: 'relacion:fuera-catalogo',
      propuesta_ref: 'propuesta:uno',
      tema_ref: 'tema:social:inventado',
      es_principal: true,
    }])

    expect(result.success).toBe(false)
  })

  it('exige entre 1 y 3 temas catalogados y exactamente un principal por propuesta', () => {
    const raw = emptyCorpus()
    raw.propuestas = [{
      externalId: 'propuesta:uno',
      plan_ref: 'plan:uno',
      titulo_corto: 'Propuesta',
      resumen_conciso: 'Resumen de propuesta.',
      cita_textual: 'Cita literal suficientemente larga para probar el esquema.',
      pagina_pdf_inicio: 1,
    }]
    raw.propuesta_tema = [{
      externalId: 'relacion:uno',
      propuesta_ref: 'propuesta:uno',
      tema_ref: topicCatalog[0]!.externalId,
      es_principal: false,
    }]

    const result = validateCorpusData(raw)

    expect(result.errors.join(' ')).toContain('exactamente un tema principal')
  })

  it('avisa de candidatos de fórmula pendientes en validate y dry-run sin bloquearlos', async () => {
    const raw = formulaCorpus()
    const apply = vi.fn()

    const validation = await runCorpusMode('validate', raw, { apply })
    const dryRun = await runCorpusMode('dry-run', raw, {
      apply,
      dryRun: async (data) => simulatedDryRun(data),
    })

    expect(validation.status).toBe('VALID')
    expect(validation.pendingCandidates).toEqual([
      'candidato:formula-uno — Persona de prueba',
    ])
    expect(dryRun.status).toBe('SIMULATED')
    expect(dryRun.writesPerformed).toBe(false)
    expect(dryRun.pendingCandidates).toEqual([
      'candidato:formula-uno — Persona de prueba',
    ])
    expect(apply).not.toHaveBeenCalled()
  })

  it('bloquea apply si una persona de la fórmula presidencial sigue pendiente', async () => {
    const apply = vi.fn()
    const result = await runCorpusMode('apply', formulaCorpus(), { apply })

    expect(result.status).toBe('FAILED')
    if (result.status !== 'FAILED') throw new Error('Apply debía quedar bloqueado.')
    expect(result.writesPerformed).toBe(false)
    expect(result.errors.join(' ')).toContain('BLOQUEO DE SEGURIDAD')
    expect(result.validation.pendingCandidates).toEqual([
      'candidato:formula-uno — Persona de prueba',
    ])
    expect(apply).not.toHaveBeenCalled()
  })

  it('permite apply solo después de marcar explícitamente verificado=true', async () => {
    const apply = vi.fn().mockResolvedValue({
      mode: 'apply',
      counts: {},
      total: 1,
      status: 'COMPLETED',
    })

    const result = await runCorpusMode('apply', formulaCorpus(true), { apply })

    expect(result.status).toBe('COMPLETED')
    expect(result.writesPerformed).toBe(true)
    expect(apply).toHaveBeenCalledTimes(1)
  })

  it('no bloquea ni cuenta candidatos cuando apply se limita a planes', async () => {
    const raw = emptyCorpus()
    raw.candidatos = 'json de personas inválido'
    raw.postulaciones = [{ registro_malformado: true }]
    const apply = vi.fn().mockResolvedValue({
      mode: 'apply',
      counts: { temas: topicCatalog.length },
      total: topicCatalog.length,
      status: 'COMPLETED',
    })

    const result = await runCorpusMode('apply', raw, { apply }, 'planes')

    expect(result.status).toBe('COMPLETED')
    expect(result.pendingCandidates).toEqual([])
    expect(apply).toHaveBeenCalledOnce()
    expect(apply.mock.calls[0]?.[1]).toBe('planes')
  })

  it.each(['SENADOR', 'DIPUTADO', 'PARLAMENTARIO_ANDINO'] as const)(
    'no exige verificado a postulantes %s sin datos personales',
    async (cargo) => {
    const raw = emptyCorpus()
    raw.partidos = [{ externalId: 'partido:uno', nombre_oficial: 'Partido de prueba' }]
    raw.candidatos = [{
      externalId: 'candidato:diputado',
      nombres_completos: 'Persona de prueba',
      verificado: false,
    }]
    raw.postulaciones = [{
      externalId: 'postulacion:diputado',
      candidato_ref: 'candidato:diputado',
      partido_ref: 'partido:uno',
      cargo,
      distrito_ref: 'distrito:nivel-nacional',
      numero_lista: 1,
    }]
    const apply = vi.fn().mockResolvedValue({
      mode: 'apply',
      counts: {},
      total: 1,
      status: 'COMPLETED',
    })

    const result = await runCorpusMode('apply', raw, { apply })

    expect(result.status).toBe('COMPLETED')
    expect(result.validation.pendingCandidates).toEqual([])
    expect(apply).toHaveBeenCalledOnce()
    },
  )

  it.each([
    ['candidato_hoja_vida', {
      externalId: 'hoja-vida:perfil',
      candidato_ref: 'candidato:perfil',
    }],
    ['candidato_trayectoria', {
      externalId: 'trayectoria:perfil',
      candidato_ref: 'candidato:perfil',
      categoria: 'LABORAL',
      cargo_o_puesto: 'Puesto de prueba',
      institucion: 'Entidad de prueba',
    }],
    ['candidato_declaraciones', {
      externalId: 'declaraciones:perfil',
      candidato_ref: 'candidato:perfil',
    }],
  ])('exige verificado si hay filas en %s aunque no haya postulación de fórmula', (collection, record) => {
    const raw = emptyCorpus()
    raw.candidatos = [{
      externalId: 'candidato:perfil',
      nombres_completos: 'Persona de prueba',
      verificado: false,
    }]
    raw[collection] = [record]

    const result = validateCorpusData(raw)

    expect(result.errors).toEqual([])
    expect(result.pendingCandidates).toEqual([
      'candidato:perfil — Persona de prueba',
    ])
  })

  it('exige periodo, distrito y numero_lista en los planes y postulaciones', () => {
    const invalidPlan = collectionSchemas.planes_gobierno.safeParse([{
      externalId: 'plan:uno',
      partido_ref: 'partido:uno',
      url_pdf: 'documents/planes/plan.pdf',
    }])
    const invalidApplication = collectionSchemas.postulaciones.safeParse([{
      externalId: 'postulacion:uno',
      candidato_ref: 'candidato:uno',
      partido_ref: 'partido:uno',
      cargo: 'PRESIDENTE',
    }])

    expect(invalidPlan.success).toBe(false)
    expect(invalidApplication.success).toBe(false)
  })

  it('valida la fuente de verificación de una propuesta y la normaliza a null si falta', () => {
    const proposal = {
      externalId: 'propuesta:uno',
      plan_ref: 'plan:uno',
      titulo_corto: 'Propuesta',
      resumen_conciso: 'Resumen documentado.',
      cita_textual: 'Cita textual documentada.',
      pagina_pdf_inicio: 12,
    }

    expect(collectionSchemas.propuestas.parse([proposal])[0]?.verificacion).toBeNull()
    expect(collectionSchemas.propuestas.parse([{
      ...proposal,
      verificada: true,
      verificacion: 'AUTOMATICA',
    }])[0]?.verificacion).toBe('AUTOMATICA')
    expect(collectionSchemas.propuestas.safeParse([{
      ...proposal,
      verificacion: 'SISTEMA',
    }]).success).toBe(false)
  })

  it('rechaza DNI en el JSON de candidatos', () => {
    const result = collectionSchemas.candidatos.safeParse([{
      externalId: 'candidato:uno',
      nombres_completos: 'Persona de prueba',
      dni: 'dato-privado',
    }])

    expect(result.success).toBe(false)
  })

  it('simula los conteos sin ejecutar apply', async () => {
    const raw = emptyCorpus()
    raw.fuentes = [{
      externalId: 'fuente:registro',
      nombre: 'Registro de prueba',
      categoria: 'OFICIAL',
      subtipo: 'PORTAL',
      url_principal: 'https://example.test/registro',
    }]
    const apply = vi.fn()

    const result = await runCorpusMode('dry-run', raw, {
      apply,
      dryRun: async (data) => simulatedDryRun(data),
    })

    expect(result.status).toBe('SIMULATED')
    expect(result.writesPerformed).toBe(false)
    expect(apply).not.toHaveBeenCalled()
  })

  it('bloquea dry-run cuando detecta una clave única ocupada en la base', async () => {
    const raw = emptyCorpus()
    const apply = vi.fn()
    const result = await runCorpusMode('dry-run', raw, {
      apply,
      dryRun: async (data) => ({
        ...simulatedDryRun(data),
        uniqueConflicts: [{
          collection: 'fuentes',
          table: 'fuentes',
          index: 'uq_fuente_nombre',
          columns: ['nombre'],
          externalId: 'fuente:duplicada',
          existingKey: { fuente_id: 5 },
        }],
      }),
    })

    expect(result.status).toBe('FAILED')
    if (result.status !== 'FAILED') throw new Error('El choque debía bloquear el dry-run.')
    expect(result.errors).toEqual([
      'Choque de clave única en fuentes.uq_fuente_nombre para fuente:duplicada.',
    ])
    expect(apply).not.toHaveBeenCalled()
  })
})
