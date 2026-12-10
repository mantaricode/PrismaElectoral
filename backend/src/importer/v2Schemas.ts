import { z } from 'zod'
import {
  topicCatalog,
  topicCatalogIds,
} from './topicCatalog.js'

const externalId = z.string()
  .min(1)
  .max(255)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/, 'Usa un identificador externo estable sin espacios.')
const requiredText = (max: number) => z.string().trim().min(1).max(max)
const nullableText = (max: number) => z.string().max(max).nullable().optional()
const nullableUrl = (max: number) => z.string().url().max(max).nullable().optional()
export function partyNameMatchKey(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '')
    .replace(/^partido-(?:(?:politico|politica|nacional)-)*/u, '')
}

export function partyExternalRefMatchKey(externalId: string) {
  const namePart = externalId.startsWith('partido:')
    ? externalId.slice('partido:'.length)
    : externalId
  return partyNameMatchKey(namePart)
}

const nullableLogoUrl = (max: number) => z.union([
  z.string().url().max(max).refine((value) => /^https?:\/\//iu.test(value)),
  z.string().max(max).regex(/^\/(?!\/)/u),
]).nullable().optional()
const positiveInt = z.number().int().min(1).max(4_294_967_295)
const unsignedInt = z.number().int().min(0).max(4_294_967_295)
const unsignedSmallInt = z.number().int().min(0).max(65_535)
const nullableSmallInt = unsignedSmallInt.nullable().optional()
const date = z.string().date().nullable().optional()
const nullableDecimal = z.number().finite().min(-99_999_999_999.99).max(99_999_999_999.99).nullable().optional()
const record = <T extends z.ZodRawShape>(shape: T) =>
  z.object({ externalId, ...shape }).strict()

const fuentes = record({
  nombre: requiredText(150),
  categoria: z.enum(['OFICIAL', 'TERCIARIA']),
  subtipo: requiredText(80),
  descripcion_uso: nullableText(280),
  url_principal: z.string().url().max(300),
  url_icono: nullableUrl(300),
  en_directorio: z.boolean().default(true),
})

const partidos = record({
  nombre_oficial: requiredText(150),
  siglas: nullableText(20),
  url_logo: nullableLogoUrl(300),
  fecha_fundacion: date,
  lider_presidente: nullableText(150),
  sede_principal: nullableText(200),
  membresia_afiliados: unsignedInt.nullable().optional(),
  descripcion_corta: nullableText(240),
  historia_origen: nullableText(65_535),
  historia_trayectoria: nullableText(65_535),
  historia_escenario: nullableText(65_535),
  posicion_espectro: nullableText(60),
  fuente_espectro_ref: externalId.nullable().optional(),
  ideologia_sintesis: nullableText(65_535),
})

const partidoIdeologia = record({
  partido_ref: externalId,
  orden: z.number().int().min(1).max(4),
  etiqueta: requiredText(60),
})

const partidoDirectivos = record({
  partido_ref: externalId,
  cargo: requiredText(100),
  nombre: requiredText(150),
  orden: unsignedSmallInt.default(0),
})

const partidoFuente = record({
  partido_ref: externalId,
  fuente_ref: externalId,
  titulo: requiredText(180),
  url: requiredText(500),
})

const catalogTopicById = new Map<string, typeof topicCatalog[number]>(
  topicCatalog.map((topic) => [topic.externalId, topic]),
)

const temas = record({
  dimension: z.enum(['SOCIAL', 'ECONOMICA', 'INSTITUCIONAL', 'AMBIENTAL']),
  nombre: requiredText(100),
}).array().superRefine((records, context) => {
  const found = new Set<string>()
  for (const [index, topic] of records.entries()) {
    const catalogTopic = catalogTopicById.get(topic.externalId)
    if (
      !catalogTopic ||
      catalogTopic.dimension !== topic.dimension ||
      catalogTopic.nombre !== topic.nombre
    ) {
      context.addIssue({
        code: 'custom',
        path: [index],
        message: 'El tema no coincide con una entrada del catálogo fijo.',
      })
      continue
    }
    found.add(topic.externalId)
  }
  for (const topic of topicCatalog) {
    if (!found.has(topic.externalId)) {
      context.addIssue({
        code: 'custom',
        message: `Falta el tema fijo ${topic.externalId} en temas.json.`,
      })
    }
  }
  if (records.length !== topicCatalog.length) {
    context.addIssue({
      code: 'custom',
      message: `temas.json debe contener exactamente ${topicCatalog.length} entradas del catálogo.`,
    })
  }
})

const planesGobierno = record({
  partido_ref: externalId,
  periodo: requiredText(20),
  url_pdf: requiredText(500),
  total_paginas: unsignedInt.nullable().optional(),
  fuente_ref: externalId.nullable().optional(),
})

const propuestas = record({
  plan_ref: externalId,
  titulo_corto: requiredText(180),
  resumen_conciso: requiredText(350),
  cita_textual: requiredText(65_535),
  seccion_documento: nullableText(150),
  pagina_pdf_inicio: positiveInt,
  meta_texto: nullableText(250),
  tiene_meta: z.boolean().default(false),
  tiene_plazo: z.boolean().default(false),
  tiene_presupuesto: z.boolean().default(false),
  tiene_responsable: z.boolean().default(false),
  verificada: z.boolean().default(false),
  verificacion: z.enum(['AUTOMATICA', 'HUMANA']).nullable().default(null),
})

const propuestaTema = record({
  propuesta_ref: externalId,
  tema_ref: z.enum(topicCatalogIds),
  es_principal: z.boolean().default(false),
})

const propuestaAcciones = record({
  propuesta_ref: externalId,
  orden: z.number().int().min(1).max(65_535),
  descripcion: requiredText(500),
})

const propuestaIndicadores = record({
  propuesta_ref: externalId,
  nombre: requiredText(200),
  valor_meta: nullableText(80),
  anio_objetivo: nullableSmallInt,
})

const distritosElectorales = record({
  nombre: requiredText(100),
})

const candidatos = record({
  nombres_completos: requiredText(180),
  url_foto: nullableUrl(300),
  verificado: z.boolean().default(false),
})

const postulaciones = record({
  candidato_ref: externalId,
  partido_ref: externalId,
  cargo: z.enum([
    'PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2',
    'SENADOR', 'DIPUTADO', 'PARLAMENTARIO_ANDINO',
  ]),
  distrito_ref: externalId,
  numero_lista: unsignedSmallInt,
  estado_inscripcion: z.enum([
    'INSCRITA', 'EN_TRAMITE', 'EXCLUIDA', 'RETIRADA', 'NO_VERIFICADA',
  ]).default('NO_VERIFICADA'),
  url_hoja_vida: nullableUrl(500),
})

const candidatoHojaVida = record({
  candidato_ref: externalId,
  fecha_nacimiento: date,
  lugar_nacimiento: nullableText(120),
  grado_academico_maximo: nullableText(200),
  educacion_tecnica: nullableText(200),
  estudios_posgrado: nullableText(200),
  anio_declaracion: nullableSmallInt,
  ingresos_totales: nullableDecimal,
  ingresos_publicos: nullableDecimal,
  ingresos_privados: nullableDecimal,
  valor_inmuebles: nullableDecimal,
  cantidad_inmuebles: nullableSmallInt,
  valor_muebles: nullableDecimal,
  cantidad_vehiculos: nullableSmallInt,
  acciones_empresas: nullableText(250),
  fuente_ref: externalId.nullable().optional(),
})

const candidatoTrayectoria = record({
  candidato_ref: externalId,
  categoria: z.enum(['ELECCION_POPULAR', 'PARTIDARIO', 'RENUNCIA', 'LABORAL']),
  anio_inicio: nullableSmallInt,
  anio_fin: nullableSmallInt,
  cargo_o_puesto: requiredText(180),
  institucion: requiredText(180),
  nota: nullableText(200),
})

const candidatoDeclaraciones = record({
  candidato_ref: externalId,
  sentencias_penales: z.enum(['DECLARA', 'NO_DECLARA']).nullable().optional(),
  detalle_sentencias: nullableText(250),
  obligaciones_familiares: z.enum(['DECLARA', 'NO_DECLARA']).nullable().optional(),
  detalle_obligaciones: nullableText(250),
  anotaciones_jee: nullableText(250),
  observaciones_patrimonio: nullableText(250),
  verificado_en: date,
  fuente_ref: externalId.nullable().optional(),
})

const casosVinculados = record({
  candidato_ref: externalId,
  fuente_ref: externalId,
  titulo: requiredText(160),
  resumen_corto: requiredText(220),
  origen: z.enum(['OFICIAL', 'PERIODISTICA']),
  estado_caso: z.enum(['DENUNCIA', 'INVESTIGACION', 'ACUSACION', 'SENTENCIA', 'ARCHIVO', 'OTRO']),
  fecha_publicacion: z.string().date(),
  url_noticia: z.string().url().max(500),
  verificado_en: date,
})

const videosCobertura = record({
  candidato_ref: externalId,
  fuente_ref: externalId,
  titulo_video: requiredText(180),
  youtube_id: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  fecha_publicacion: z.string().date(),
  resumen_contexto: requiredText(250),
})

export const collectionSchemas = {
  fuentes: z.array(fuentes),
  partidos: z.array(partidos),
  partido_ideologia: z.array(partidoIdeologia),
  partido_directivos: z.array(partidoDirectivos),
  partido_fuente: z.array(partidoFuente),
  temas,
  planes_gobierno: z.array(planesGobierno),
  propuestas: z.array(propuestas),
  propuesta_tema: z.array(propuestaTema),
  propuesta_acciones: z.array(propuestaAcciones),
  propuesta_indicadores: z.array(propuestaIndicadores),
  distritos_electorales: z.array(distritosElectorales),
  candidatos: z.array(candidatos),
  postulaciones: z.array(postulaciones),
  candidato_hoja_vida: z.array(candidatoHojaVida),
  candidato_trayectoria: z.array(candidatoTrayectoria),
  candidato_declaraciones: z.array(candidatoDeclaraciones),
  casos_vinculados: z.array(casosVinculados),
  videos_cobertura: z.array(videosCobertura),
} satisfies Record<string, z.ZodType>

export type CollectionName = keyof typeof collectionSchemas
export type CorpusRecord = Record<string, unknown> & { externalId: string }
export type CorpusData = Record<CollectionName, CorpusRecord[]>
export type CorpusTruncation = {
  collection: CollectionName
  recordIndex: number
  field: string
  originalLength: number
  maxLength: number
}
export type CorpusNormalization = {
  collection: CollectionName
  recordIndex: number
  field: string
  from: string
  to: string
}

export const collectionFiles: Record<CollectionName, string> = {
  fuentes: 'fuentes.json',
  partidos: 'partidos.json',
  partido_ideologia: 'partido_ideologia.json',
  partido_directivos: 'partido_directivos.json',
  partido_fuente: 'partido_fuente.json',
  temas: 'temas.json',
  planes_gobierno: 'planes_gobierno.json',
  propuestas: 'propuestas.json',
  propuesta_tema: 'propuesta_tema.json',
  propuesta_acciones: 'propuesta_acciones.json',
  propuesta_indicadores: 'propuesta_indicadores.json',
  distritos_electorales: 'distritos_electorales.json',
  candidatos: 'candidatos.json',
  postulaciones: 'postulaciones.json',
  candidato_hoja_vida: 'candidato_hoja_vida.json',
  candidato_trayectoria: 'candidato_trayectoria.json',
  candidato_declaraciones: 'candidato_declaraciones.json',
  casos_vinculados: 'casos_vinculados.json',
  videos_cobertura: 'videos_cobertura.json',
}

export const importOrder: CollectionName[] = [
  'fuentes',
  'partidos',
  'temas',
  'distritos_electorales',
  'candidatos',
  'partido_ideologia',
  'partido_directivos',
  'partido_fuente',
  'planes_gobierno',
  'propuestas',
  'propuesta_tema',
  'propuesta_acciones',
  'propuesta_indicadores',
  'postulaciones',
  'candidato_hoja_vida',
  'candidato_trayectoria',
  'candidato_declaraciones',
  'casos_vinculados',
  'videos_cobertura',
]

export type CorpusScope = 'all' | 'planes' | 'candidatos' | 'listas'

export const planScopeCollections = [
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
] as const satisfies readonly CollectionName[]

export const candidateScopeCollections = [
  'candidatos',
  'postulaciones',
  'candidato_hoja_vida',
  'candidato_trayectoria',
  'candidato_declaraciones',
] as const satisfies readonly CollectionName[]

export const candidateListScopeCollections = [
  'distritos_electorales',
  'candidatos',
  'postulaciones',
] as const satisfies readonly CollectionName[]

export function collectionsForScope(scope: CorpusScope = 'all'): readonly CollectionName[] {
  if (scope === 'planes') return planScopeCollections
  if (scope === 'candidatos') return candidateScopeCollections
  if (scope === 'listas') return candidateListScopeCollections
  return importOrder
}

type TableSpec = {
  table: string
  columns: Record<string, string>
  references?: Record<string, CollectionName>
  primary: string[]
  autoIncrement?: string
}

export const tableSpecs: Record<CollectionName, TableSpec> = {
  fuentes: {
    table: 'fuentes',
    columns: {
      nombre: 'nombre', categoria: 'categoria', subtipo: 'subtipo',
      descripcion_uso: 'descripcion_uso', url_principal: 'url_principal',
      url_icono: 'url_icono', en_directorio: 'en_directorio',
    },
    primary: ['fuente_id'], autoIncrement: 'fuente_id',
  },
  partidos: {
    table: 'partidos',
    columns: {
      nombre_oficial: 'nombre_oficial', siglas: 'siglas', url_logo: 'url_logo',
      fecha_fundacion: 'fecha_fundacion', lider_presidente: 'lider_presidente',
      sede_principal: 'sede_principal', membresia_afiliados: 'membresia_afiliados',
      descripcion_corta: 'descripcion_corta', historia_origen: 'historia_origen',
      historia_trayectoria: 'historia_trayectoria', historia_escenario: 'historia_escenario',
      posicion_espectro: 'posicion_espectro', fuente_espectro_ref: 'fuente_espectro_id',
      ideologia_sintesis: 'ideologia_sintesis',
    },
    references: { fuente_espectro_ref: 'fuentes' },
    primary: ['partido_id'], autoIncrement: 'partido_id',
  },
  partido_ideologia: {
    table: 'partido_ideologia',
    columns: { partido_ref: 'partido_id', orden: 'orden', etiqueta: 'etiqueta' },
    references: { partido_ref: 'partidos' },
    primary: ['partido_id', 'orden'],
  },
  partido_directivos: {
    table: 'partido_directivos',
    columns: { partido_ref: 'partido_id', cargo: 'cargo', nombre: 'nombre', orden: 'orden' },
    references: { partido_ref: 'partidos' },
    primary: ['directivo_id'], autoIncrement: 'directivo_id',
  },
  partido_fuente: {
    table: 'partido_fuente',
    columns: { partido_ref: 'partido_id', fuente_ref: 'fuente_id', titulo: 'titulo', url: 'url' },
    references: { partido_ref: 'partidos', fuente_ref: 'fuentes' },
    primary: ['partido_id', 'fuente_id', 'url'],
  },
  temas: {
    table: 'temas',
    columns: { dimension: 'dimension', nombre: 'nombre' },
    primary: ['tema_id'], autoIncrement: 'tema_id',
  },
  planes_gobierno: {
    table: 'planes_gobierno',
    columns: {
      partido_ref: 'partido_id', periodo: 'periodo', url_pdf: 'url_pdf',
      total_paginas: 'total_paginas', fuente_ref: 'fuente_id',
    },
    references: { partido_ref: 'partidos', fuente_ref: 'fuentes' },
    primary: ['plan_id'], autoIncrement: 'plan_id',
  },
  propuestas: {
    table: 'propuestas',
    columns: {
      plan_ref: 'plan_id', titulo_corto: 'titulo_corto', resumen_conciso: 'resumen_conciso',
      cita_textual: 'cita_textual', seccion_documento: 'seccion_documento',
      pagina_pdf_inicio: 'pagina_pdf_inicio', meta_texto: 'meta_texto',
      tiene_meta: 'tiene_meta', tiene_plazo: 'tiene_plazo',
      tiene_presupuesto: 'tiene_presupuesto', tiene_responsable: 'tiene_responsable',
      verificada: 'verificada', verificacion: 'verificacion',
    },
    references: { plan_ref: 'planes_gobierno' },
    primary: ['propuesta_id'], autoIncrement: 'propuesta_id',
  },
  propuesta_tema: {
    table: 'propuesta_tema',
    columns: { propuesta_ref: 'propuesta_id', tema_ref: 'tema_id', es_principal: 'es_principal' },
    references: { propuesta_ref: 'propuestas', tema_ref: 'temas' },
    primary: ['propuesta_id', 'tema_id'],
  },
  propuesta_acciones: {
    table: 'propuesta_acciones',
    columns: { propuesta_ref: 'propuesta_id', orden: 'orden', descripcion: 'descripcion' },
    references: { propuesta_ref: 'propuestas' },
    primary: ['accion_id'], autoIncrement: 'accion_id',
  },
  propuesta_indicadores: {
    table: 'propuesta_indicadores',
    columns: {
      propuesta_ref: 'propuesta_id', nombre: 'nombre', valor_meta: 'valor_meta',
      anio_objetivo: 'anio_objetivo',
    },
    references: { propuesta_ref: 'propuestas' },
    primary: ['indicador_id'], autoIncrement: 'indicador_id',
  },
  distritos_electorales: {
    table: 'distritos_electorales',
    columns: { nombre: 'nombre' },
    primary: ['distrito_id'], autoIncrement: 'distrito_id',
  },
  candidatos: {
    table: 'candidatos',
    columns: { dni: 'dni', nombres_completos: 'nombres_completos', url_foto: 'url_foto' },
    primary: ['candidato_id'], autoIncrement: 'candidato_id',
  },
  postulaciones: {
    table: 'postulaciones',
    columns: {
      candidato_ref: 'candidato_id', partido_ref: 'partido_id', cargo: 'cargo',
      distrito_ref: 'distrito_id', numero_lista: 'numero_lista',
      estado_inscripcion: 'estado_inscripcion', url_hoja_vida: 'url_hoja_vida',
    },
    references: { candidato_ref: 'candidatos', partido_ref: 'partidos', distrito_ref: 'distritos_electorales' },
    primary: ['postulacion_id'], autoIncrement: 'postulacion_id',
  },
  candidato_hoja_vida: {
    table: 'candidato_hoja_vida',
    columns: {
      candidato_ref: 'candidato_id', fecha_nacimiento: 'fecha_nacimiento',
      lugar_nacimiento: 'lugar_nacimiento', grado_academico_maximo: 'grado_academico_maximo',
      educacion_tecnica: 'educacion_tecnica', estudios_posgrado: 'estudios_posgrado',
      anio_declaracion: 'anio_declaracion', ingresos_totales: 'ingresos_totales',
      ingresos_publicos: 'ingresos_publicos', ingresos_privados: 'ingresos_privados',
      valor_inmuebles: 'valor_inmuebles', cantidad_inmuebles: 'cantidad_inmuebles',
      valor_muebles: 'valor_muebles', cantidad_vehiculos: 'cantidad_vehiculos',
      acciones_empresas: 'acciones_empresas', fuente_ref: 'fuente_id',
    },
    references: { candidato_ref: 'candidatos', fuente_ref: 'fuentes' },
    primary: ['candidato_id'],
  },
  candidato_trayectoria: {
    table: 'candidato_trayectoria',
    columns: {
      candidato_ref: 'candidato_id', categoria: 'categoria', anio_inicio: 'anio_inicio',
      anio_fin: 'anio_fin', cargo_o_puesto: 'cargo_o_puesto',
      institucion: 'institucion', nota: 'nota',
    },
    references: { candidato_ref: 'candidatos' },
    primary: ['trayectoria_id'], autoIncrement: 'trayectoria_id',
  },
  candidato_declaraciones: {
    table: 'candidato_declaraciones',
    columns: {
      candidato_ref: 'candidato_id', sentencias_penales: 'sentencias_penales',
      detalle_sentencias: 'detalle_sentencias', obligaciones_familiares: 'obligaciones_familiares',
      detalle_obligaciones: 'detalle_obligaciones', anotaciones_jee: 'anotaciones_jee',
      observaciones_patrimonio: 'observaciones_patrimonio', verificado_en: 'verificado_en',
      fuente_ref: 'fuente_id',
    },
    references: { candidato_ref: 'candidatos', fuente_ref: 'fuentes' },
    primary: ['candidato_id'],
  },
  casos_vinculados: {
    table: 'casos_vinculados',
    columns: {
      candidato_ref: 'candidato_id', fuente_ref: 'fuente_id', titulo: 'titulo',
      resumen_corto: 'resumen_corto', origen: 'origen', estado_caso: 'estado_caso',
      fecha_publicacion: 'fecha_publicacion', url_noticia: 'url_noticia',
      verificado_en: 'verificado_en',
    },
    references: { candidato_ref: 'candidatos', fuente_ref: 'fuentes' },
    primary: ['caso_id'], autoIncrement: 'caso_id',
  },
  videos_cobertura: {
    table: 'videos_cobertura',
    columns: {
      candidato_ref: 'candidato_id', fuente_ref: 'fuente_id', titulo_video: 'titulo_video',
      youtube_id: 'youtube_id', fecha_publicacion: 'fecha_publicacion',
      resumen_contexto: 'resumen_contexto',
    },
    references: { candidato_ref: 'candidatos', fuente_ref: 'fuentes' },
    primary: ['video_id'], autoIncrement: 'video_id',
  },
}

export const referenceTargets: Partial<Record<CollectionName, Record<string, CollectionName>>> =
  Object.fromEntries(
    Object.entries(tableSpecs)
      .filter(([, spec]) => spec.references)
      .map(([name, spec]) => [name, spec.references]),
  ) as Partial<Record<CollectionName, Record<string, CollectionName>>>

const varcharLimits: Partial<Record<CollectionName, Record<string, number>>> = {
  candidatos: { nombres_completos: 180, url_foto: 300 },
  postulaciones: { url_hoja_vida: 500 },
  candidato_hoja_vida: {
    lugar_nacimiento: 120,
    grado_academico_maximo: 200,
    educacion_tecnica: 200,
    estudios_posgrado: 200,
    acciones_empresas: 250,
  },
  candidato_trayectoria: {
    cargo_o_puesto: 180,
    institucion: 180,
    nota: 200,
  },
  candidato_declaraciones: {
    detalle_sentencias: 250,
    detalle_obligaciones: 250,
    anotaciones_jee: 250,
    observaciones_patrimonio: 250,
  },
}

function truncateWithEllipsis(value: string, maxLength: number) {
  const characters = Array.from(value)
  if (characters.length <= maxLength) return value
  if (maxLength <= 3) return characters.slice(0, maxLength).join('')
  return `${characters.slice(0, maxLength - 3).join('')}...`
}

function normalizeCollectionRecords(
  collection: CollectionName,
  value: unknown,
  truncations: CorpusTruncation[],
  normalizations: CorpusNormalization[],
) {
  if (!Array.isArray(value)) return value

  const limits = varcharLimits[collection] ?? {}
  return value.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item
    const record = item as Record<string, unknown>
    const normalized = { ...record }

    for (const [field, maxLength] of Object.entries(limits)) {
      const fieldValue = normalized[field]
      if (typeof fieldValue !== 'string') continue
      const originalLength = Array.from(fieldValue).length
      if (originalLength <= maxLength) continue
      normalized[field] = truncateWithEllipsis(fieldValue, maxLength)
      truncations.push({
        collection,
        recordIndex: index + 1,
        field,
        originalLength,
        maxLength,
      })
    }

    if (
      collection === 'postulaciones' &&
      normalized.estado_inscripcion === 'RENUNCIA'
    ) {
      normalized.estado_inscripcion = 'RETIRADA'
      normalizations.push({
        collection,
        recordIndex: index + 1,
        field: 'estado_inscripcion',
        from: 'RENUNCIA',
        to: 'RETIRADA',
      })
    }

    if (collection === 'candidato_declaraciones') {
      for (const field of ['sentencias_penales', 'obligaciones_familiares']) {
        if (normalized[field] !== 'SI_DECLARA') continue
        normalized[field] = 'DECLARA'
        normalizations.push({
          collection,
          recordIndex: index + 1,
          field,
          from: 'SI_DECLARA',
          to: 'DECLARA',
        })
      }
    }

    return normalized
  })
}

const formulaRoles = new Set(['PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2'])

export function getPendingCandidates(data: CorpusData, scope: CorpusScope = 'all') {
  if (scope === 'planes') return []

  const candidatesRequiringReview = new Set<string>()
  for (const application of data.postulaciones) {
    if (
      typeof application.cargo === 'string' &&
      formulaRoles.has(application.cargo) &&
      typeof application.candidato_ref === 'string'
    ) {
      candidatesRequiringReview.add(application.candidato_ref)
    }
  }
  for (const personalRecord of [
    ...data.candidato_hoja_vida,
    ...data.candidato_trayectoria,
    ...data.candidato_declaraciones,
  ]) {
    if (typeof personalRecord.candidato_ref === 'string') {
      candidatesRequiringReview.add(personalRecord.candidato_ref)
    }
  }

  return data.candidatos
    .filter((item) => candidatesRequiringReview.has(item.externalId) && item.verificado !== true)
    .map((item) => `${item.externalId} — ${String(item.nombres_completos)}`)
}

export function pendingCandidateMessage(pendingCandidates: readonly string[]) {
  return `Candidatos pendientes de revisión manual: ${pendingCandidates.join('; ')}. Cambia verificado a true solo después de contrastar el PDF.`
}

export function validateCorpusData(
  raw: Record<string, unknown>,
  scope: CorpusScope = 'all',
) {
  const errors: string[] = []
  const truncations: CorpusTruncation[] = []
  const normalizations: CorpusNormalization[] = []
  const selectedCollections = new Set(collectionsForScope(scope))
  const parsed = {} as CorpusData
  for (const name of Object.keys(collectionSchemas) as CollectionName[]) {
    parsed[name] = []
  }

  for (const [name, schema] of Object.entries(collectionSchemas) as [CollectionName, z.ZodType][]) {
    if (!selectedCollections.has(name)) continue
    const normalizedInput = normalizeCollectionRecords(
      name,
      raw[name],
      truncations,
      normalizations,
    )
    const result = schema.safeParse(normalizedInput)
    if (!result.success) {
      for (const issue of result.error.issues) {
        errors.push(`${collectionFiles[name]}[${issue.path.join('.') || 'raíz'}]: ${issue.message}`)
      }
      parsed[name] = []
      continue
    }

    const records = result.data as CorpusRecord[]
    const seen = new Set<string>()
    for (const [index, item] of records.entries()) {
      if (seen.has(item.externalId)) errors.push(`${collectionFiles[name]}[${index}]: externalId duplicado "${item.externalId}".`)
      seen.add(item.externalId)
    }
    parsed[name] = records
  }

  if (errors.length > 0) {
    return {
      data: parsed,
      errors,
      pendingCandidates: [] as string[],
      truncations,
      normalizations,
    }
  }

  const ids = new Map<CollectionName, Set<string>>()
  for (const name of selectedCollections) {
    ids.set(name, new Set(parsed[name].map((item) => item.externalId)))
  }
  if (selectedCollections.has('distritos_electorales')) {
    ids.get('distritos_electorales')?.add('distrito:nivel-nacional')
  }

  for (const [source, fields] of Object.entries(referenceTargets) as [CollectionName, Record<string, CollectionName>][]) {
    if (!selectedCollections.has(source)) continue
    for (const item of parsed[source]) {
      for (const [field, target] of Object.entries(fields)) {
        const externalRef = item[field]
        if (externalRef === null || externalRef === undefined) continue
        const targetIds = ids.get(target)
        if (!targetIds) continue
        if (typeof externalRef === 'string' && !targetIds.has(externalRef)) {
          errors.push(`${collectionFiles[source]}[externalId=${item.externalId}].${field}: no existe ${collectionFiles[target]}[externalId=${externalRef}].`)
        }
      }
    }
  }

  const proposalTopicsByProposal = new Map<string, CorpusRecord[]>()
  for (const relation of parsed.propuesta_tema) {
    const proposalRef = String(relation.propuesta_ref)
    const relations = proposalTopicsByProposal.get(proposalRef) ?? []
    relations.push(relation)
    proposalTopicsByProposal.set(proposalRef, relations)
  }
  for (const proposal of parsed.propuestas) {
    const relations = proposalTopicsByProposal.get(String(proposal.externalId)) ?? []
    const principalCount = relations.filter((relation) => relation.es_principal === true).length
    if (relations.length < 1 || relations.length > 3) {
      errors.push(
        `propuesta_tema.json[propuesta_ref=${proposal.externalId}]: cada propuesta debe tener entre 1 y 3 temas del catálogo.`,
      )
    }
    if (principalCount !== 1) {
      errors.push(
        `propuesta_tema.json[propuesta_ref=${proposal.externalId}]: cada propuesta debe tener exactamente un tema principal.`,
      )
    }
  }

  for (const item of selectedCollections.has('postulaciones') ? parsed.postulaciones : []) {
    const nationalDistrict = item.distrito_ref === 'distrito:nivel-nacional'
    if (['PRESIDENTE', 'VICEPRESIDENTE_1', 'VICEPRESIDENTE_2'].includes(String(item.cargo))) {
      if (item.numero_lista !== 0 || !nationalDistrict) {
        errors.push(`postulaciones.json[externalId=${item.externalId}]: la fórmula presidencial requiere numero_lista=0 y distrito_ref=distrito:nivel-nacional.`)
      }
    } else if (Number(item.numero_lista) < 1) {
      errors.push(`postulaciones.json[externalId=${item.externalId}]: las listas parlamentarias comienzan en 1.`)
    }
  }

  const pendingCandidates = getPendingCandidates(parsed, scope)

  return { data: parsed, errors, pendingCandidates, truncations, normalizations }
}
