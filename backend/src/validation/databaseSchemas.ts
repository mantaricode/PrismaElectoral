import { z } from 'zod'

const text = (max: number) => z.string().trim().max(max)
const requiredText = (max: number) => text(max).min(1)
const nullableText = (max: number) => text(max).nullable().optional()
const id = z.number().int().min(1).max(4_294_967_295)
const optionalId = id.nullable().optional()
const optionalUnsignedSmallInt = z.number().int().min(0).max(65_535).nullable().optional()
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(0)
  parsed.setUTCHours(0, 0, 0, 0)
  parsed.setUTCFullYear(year!, month! - 1, day!)
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month! - 1 && parsed.getUTCDate() === day
}, 'La fecha no existe en el calendario')
const optionalDate = date.nullable().optional()
const bool = z.boolean()
const dateTime = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/)
  .refine((value) => {
    const [datePart, timePart] = value.replace('T', ' ').split(' ')
    const [hours, minutes, seconds] = timePart!.split(':').map((part) => Number(part.split('.')[0]))
    return date.safeParse(datePart).success && hours! <= 23 && minutes! <= 59 && seconds! <= 59
  }, 'La fecha y hora no son válidas')
const evidenceRole = z.enum(['PRINCIPAL', 'COMPLEMENTARIA', 'CONTRADICTORIA'])

const electionFields = z.object({
  nombre: requiredText(200),
  tipo_eleccion: z.enum(['GENERAL', 'REGIONAL', 'MUNICIPAL', 'CONGRESAL', 'PARLAMENTO_ANDINO', 'OTRA']).optional(),
  pais: text(100).optional(),
  fecha_votacion: optionalDate,
  periodo_gobierno: nullableText(40),
  estado: z.enum(['PLANIFICADA', 'EN_CURSO', 'FINALIZADA', 'CANCELADA']).optional(),
  descripcion: nullableText(65_535),
})
export const electionCreateSchema = electionFields.strict()
export const electionUpdateSchema = electionFields.partial().strict()

const partyFields = z.object({
  nombre: requiredText(200),
  siglas: nullableText(30),
  descripcion: nullableText(65_535),
  sitio_web: nullableText(2048),
  logo_url: nullableText(2048),
  estado_registro: z.enum(['INSCRITO', 'EN_PROCESO', 'CANCELADO', 'NO_VERIFICADO', 'OTRO']).optional(),
  activo: bool.optional(),
})
export const partyCreateSchema = partyFields.strict()
export const partyUpdateSchema = partyFields.partial().strict()

const candidateFields = z.object({
  nombre_completo: requiredText(220),
  biografia: nullableText(65_535),
  fotografia_url: nullableText(2048),
  fecha_nacimiento: optionalDate,
  activo: bool.optional(),
})
export const candidateCreateSchema = candidateFields.strict()
export const candidateUpdateSchema = candidateFields.partial().strict()

const candidacyFields = z.object({
  eleccion_id: id,
  candidato_id: id,
  partido_id: id,
  cargo_postulado: requiredText(120),
  estado_inscripcion: z.enum(['INSCRITA', 'EN_TRAMITE', 'EXCLUIDA', 'RETIRADA', 'NO_VERIFICADA', 'OTRO']).optional(),
  numero_lista: nullableText(30),
  observaciones: nullableText(65_535),
})
export const candidacyCreateSchema = candidacyFields.strict()
export const candidacyUpdateSchema = candidacyFields.partial().strict()

const governmentPlanFields = z.object({
  eleccion_id: id,
  partido_id: id,
  titulo: requiredText(300),
  descripcion: nullableText(65_535),
  periodo: nullableText(40),
  version_documento: text(40).optional(),
  estado_verificacion: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADO', 'OBSERVADO']).optional(),
})
export const governmentPlanCreateSchema = governmentPlanFields.strict()
export const governmentPlanUpdateSchema = governmentPlanFields.partial().strict()

const topicFields = z.object({
  tema_padre_id: optionalId,
  nombre: requiredText(150),
  slug: requiredText(170),
  descripcion: nullableText(65_535),
  activo: bool.optional(),
})
export const topicCreateSchema = topicFields.strict()
export const topicUpdateSchema = topicFields.partial().strict()

const sourceFields = z.object({
  naturaleza: z.enum(['OFICIAL', 'TERCERO']),
  tipo_documento: z.enum(['PLAN_GOBIERNO', 'HOJA_VIDA', 'RESOLUCION', 'DISPOSICION_FISCAL', 'SENTENCIA', 'NORMA', 'NOTICIA', 'INFORME', 'DECLARACION', 'OTRO']).optional(),
  titulo: requiredText(500),
  entidad_emisora: nullableText(220),
  fecha_publicacion: optionalDate,
  fecha_consulta: optionalDate,
  url_original: nullableText(2048),
  nombre_archivo: nullableText(255),
  ruta_archivo: nullableText(1000),
  tipo_mime: nullableText(120),
  numero_paginas: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  hash_sha256: z.string().length(64).nullable().optional(),
  estado_verificacion: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA', 'NO_DISPONIBLE']).optional(),
  observaciones: nullableText(65_535),
})
export const sourceCreateSchema = sourceFields.strict()
export const sourceUpdateSchema = sourceFields.partial().strict()

const proposalFields = z.object({
  plan_id: id,
  codigo: requiredText(60),
  titulo: requiredText(300),
  resumen: requiredText(65_535),
  objetivo: nullableText(65_535),
  poblacion_objetivo: nullableText(65_535),
  alcance_territorial: nullableText(65_535),
  plazo_general: nullableText(150),
  orden_documento: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  estado_verificacion: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA']).optional(),
})
export const proposalCreateSchema = proposalFields.strict()
export const proposalUpdateSchema = proposalFields.partial().strict()

const proposalActionFields = z.object({
  propuesta_id: id,
  descripcion: requiredText(65_535),
  orden: z.number().int().min(0).max(65_535).optional(),
})
export const proposalActionCreateSchema = proposalActionFields.strict()
export const proposalActionUpdateSchema = proposalActionFields.partial().strict()

const proposalIndicatorFields = z.object({
  propuesta_id: id,
  nombre: requiredText(250),
  descripcion: nullableText(65_535),
  valor_base: z.number().finite().min(-99_999_999_999_999.9999).max(99_999_999_999_999.9999).nullable().optional(),
  valor_objetivo: z.number().finite().min(-99_999_999_999_999.9999).max(99_999_999_999_999.9999).nullable().optional(),
  unidad_medida: nullableText(80),
  anio_base: optionalUnsignedSmallInt,
  anio_objetivo: optionalUnsignedSmallInt,
  meta_textual: nullableText(65_535),
})
export const proposalIndicatorCreateSchema = proposalIndicatorFields.strict()
export const proposalIndicatorUpdateSchema = proposalIndicatorFields.partial().strict()

const proposalTopicFields = z.object({
  propuesta_id: id,
  tema_id: id,
  es_principal: bool.optional(),
})
export const proposalTopicCreateSchema = proposalTopicFields.strict()
export const proposalTopicUpdateSchema = proposalTopicFields.partial().strict()

const planSourceFields = z.object({
  plan_id: id,
  fuente_id: id,
  rol_documental: z.enum(['DOCUMENTO_ORIGINAL', 'COPIA', 'REFERENCIA_COMPLEMENTARIA', 'OTRO']).optional(),
  es_fuente_principal: bool.optional(),
  observaciones: nullableText(65_535),
})
export const planSourceCreateSchema = planSourceFields.strict()
export const planSourceUpdateSchema = planSourceFields.partial().strict()

const proposalEvidenceFields = z.object({
  propuesta_id: id,
  fuente_id: id,
  pagina_pdf_inicio: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  pagina_pdf_fin: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  pagina_impresa_inicio: nullableText(30),
  pagina_impresa_fin: nullableText(30),
  extracto_literal: requiredText(65_535),
  rol_evidencia: evidenceRole.optional(),
  estado_verificacion: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA']).optional(),
  observaciones: nullableText(65_535),
})
export const proposalEvidenceCreateSchema = proposalEvidenceFields.strict()
export const proposalEvidenceUpdateSchema = proposalEvidenceFields.partial().strict()

const personEvidenceFields = z.object({
  candidato_id: id,
  fuente_id: id,
  dato_respaldado: requiredText(220),
  extracto_literal: requiredText(65_535),
  pagina_pdf_inicio: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  pagina_pdf_fin: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  pagina_impresa_inicio: nullableText(30),
  pagina_impresa_fin: nullableText(30),
  estado_verificacion: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA']).optional(),
  es_evidencia_principal: bool.optional(),
  observaciones: nullableText(65_535),
})
export const candidateEvidenceCreateSchema = personEvidenceFields.strict()
export const candidateEvidenceUpdateSchema = personEvidenceFields.partial().strict()

const partyEvidenceFields = personEvidenceFields.omit({ candidato_id: true }).extend({ partido_id: id })
export const partyEvidenceCreateSchema = partyEvidenceFields.strict()
export const partyEvidenceUpdateSchema = partyEvidenceFields.partial().strict()

const antecedentFields = z.object({
  candidato_id: id,
  titulo: requiredText(300),
  descripcion: requiredText(65_535),
  tipo_antecedente: z.enum(['DENUNCIA', 'INVESTIGACION', 'PROCESO_FISCAL', 'PROCESO_JUDICIAL', 'SENTENCIA', 'SANCION_ADMINISTRATIVA', 'OTRO']).optional(),
  estado_juridico: nullableText(220),
  identificador_proceso: nullableText(150),
  fecha_hecho: optionalDate,
  fecha_registro: optionalDate,
  fecha_corte_estado: optionalDate,
  estado_verificacion: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADO', 'OBSERVADO']).optional(),
})
export const antecedentCreateSchema = antecedentFields.strict()
export const antecedentUpdateSchema = antecedentFields.partial().strict()

const antecedentEvidenceFields = z.object({
  antecedente_id: id,
  fuente_id: id,
  pagina_pdf_inicio: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  pagina_pdf_fin: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  pagina_impresa_inicio: nullableText(30),
  pagina_impresa_fin: nullableText(30),
  extracto_literal: requiredText(65_535),
  rol_evidencia: evidenceRole.optional(),
  estado_verificacion: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA']).optional(),
  observaciones: nullableText(65_535),
})
export const antecedentEvidenceCreateSchema = antecedentEvidenceFields.strict()
export const antecedentEvidenceUpdateSchema = antecedentEvidenceFields.partial().strict()

const conflictFields = z.object({
  propuesta_id: optionalId,
  antecedente_id: optionalId,
  candidato_id: optionalId,
  partido_id: optionalId,
  plan_id: optionalId,
  tipo_conflicto: z.enum(['CONTENIDO', 'FECHA', 'ESTADO_JURIDICO', 'IDENTIDAD', 'CIFRA', 'OTRO']).optional(),
  descripcion_conflicto: requiredText(65_535),
  estado: z.enum(['PENDIENTE', 'EN_REVISION', 'RESUELTO', 'NO_RESOLUBLE']).optional(),
  criterio_resolucion: nullableText(65_535),
  resuelto_en: dateTime.nullable().optional(),
})
export const documentaryConflictCreateSchema = conflictFields.strict().superRefine((value, context) => {
  const targets = [value.propuesta_id, value.antecedente_id, value.candidato_id, value.partido_id, value.plan_id]
    .filter((target) => target !== undefined && target !== null)
  if (targets.length !== 1) {
    context.addIssue({ code: 'custom', message: 'El conflicto debe referenciar exactamente una entidad afectada.' })
  }
})
export const documentaryConflictUpdateSchema = conflictFields.partial().strict()

const conflictSourceFields = z.object({
  conflicto_id: id,
  fuente_id: id,
  pagina_pdf: z.number().int().min(0).max(4_294_967_295).nullable().optional(),
  extracto_literal: nullableText(65_535),
  papel_en_conflicto: z.enum(['RESPALDA_VERSION_A', 'RESPALDA_VERSION_B', 'CONTEXTUAL', 'OTRO']).optional(),
  observaciones: nullableText(65_535),
})
export const conflictSourceCreateSchema = conflictSourceFields.strict()
export const conflictSourceUpdateSchema = conflictSourceFields.partial().strict()

export const proposalWithTopicsCreateSchema = z.object({
  proposal: proposalCreateSchema,
  topics: z.array(proposalTopicCreateSchema.omit({ propuesta_id: true })).default([]),
}).strict()

export const planWithSourcesCreateSchema = z.object({
  plan: governmentPlanCreateSchema,
  sources: z.array(planSourceCreateSchema.omit({ plan_id: true })).default([]),
}).strict()

export const antecedentWithEvidenceCreateSchema = z.object({
  antecedent: antecedentCreateSchema,
  evidences: z.array(antecedentEvidenceCreateSchema.omit({ antecedente_id: true })).default([]),
}).strict()

export const conflictWithSourcesCreateSchema = z.object({
  conflict: documentaryConflictCreateSchema,
  sources: z.array(conflictSourceCreateSchema.omit({ conflicto_id: true })).default([]),
}).strict()

export const entityIdParamsSchema = z.object({ id })
export const candidateQuerySchema = z.object({ search: text(100).optional() }).strict()
export const proposalQuerySchema = z.object({ topicId: z.coerce.number().int().min(1).max(4_294_967_295).optional() }).strict()

const catalogPage = z.coerce.number().int().min(1).max(4_294_967_295).default(1)
const catalogLimit = z.coerce.number().int().min(1).max(100).default(20)
const catalogSortOrder = z.enum(['asc', 'desc']).default('asc')
const activeFilter = z.enum(['true', 'false', '1', '0']).transform((value) => value === 'true' || value === '1')

export const partyCatalogQuerySchema = z.object({
  page: catalogPage,
  limit: catalogLimit,
  search: text(500).optional(),
  estado_registro: z.enum(['INSCRITO', 'EN_PROCESO', 'CANCELADO', 'NO_VERIFICADO', 'OTRO']).optional(),
  activo: activeFilter.optional(),
  sortBy: z.enum(['id', 'nombre', 'siglas', 'estado_registro']).default('nombre'),
  sortOrder: catalogSortOrder,
}).strict()

export const sourceCatalogQuerySchema = z.object({
  page: catalogPage,
  limit: catalogLimit,
  search: text(500).optional(),
  naturaleza: z.enum(['OFICIAL', 'TERCERO']).optional(),
  tipo_documento: z.enum([
    'PLAN_GOBIERNO', 'HOJA_VIDA', 'RESOLUCION', 'DISPOSICION_FISCAL', 'SENTENCIA',
    'NORMA', 'NOTICIA', 'INFORME', 'DECLARACION', 'OTRO',
  ]).optional(),
  entidad_emisora: text(220).min(1).optional(),
  estado_verificacion: z.enum(['PENDIENTE', 'EN_REVISION', 'VERIFICADA', 'OBSERVADA', 'NO_DISPONIBLE']).optional(),
  sortBy: z.enum([
    'id', 'titulo', 'entidad_emisora', 'fecha_publicacion', 'naturaleza',
    'tipo_documento', 'estado_verificacion',
  ]).default('titulo'),
  sortOrder: catalogSortOrder,
}).strict()

export type PartyCatalogQuery = z.infer<typeof partyCatalogQuerySchema>
export type SourceCatalogQuery = z.infer<typeof sourceCatalogQuerySchema>
