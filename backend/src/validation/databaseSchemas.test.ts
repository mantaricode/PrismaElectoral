import { describe, expect, it } from 'vitest'
import {
  candidateCreateSchema,
  candidacyCreateSchema,
  documentaryConflictCreateSchema,
  proposalCreateSchema,
  proposalEvidenceCreateSchema,
  sourceCreateSchema,
} from './databaseSchemas.js'

describe('esquemas de validación del modelo relacional', () => {
  it('valida una persona sin relación directa con el partido', () => {
    expect(candidateCreateSchema.safeParse({
      nombre_completo: 'Persona candidata',
      activo: true,
    }).success).toBe(true)
    expect(candidateCreateSchema.safeParse({
      nombre_completo: 'Persona candidata',
      partido_id: 4,
    }).success).toBe(false)
  })

  it('exige las tres relaciones de una candidatura y limita sus ENUMs al DDL', () => {
    expect(candidacyCreateSchema.safeParse({
      eleccion_id: 1,
      candidato_id: 2,
      partido_id: 3,
      cargo_postulado: 'Presidencia',
      estado_inscripcion: 'INSCRITA',
    }).success).toBe(true)
    expect(candidacyCreateSchema.safeParse({
      eleccion_id: 1,
      candidato_id: 2,
      partido_id: 3,
      cargo_postulado: 'Presidencia',
      estado_inscripcion: 'APROBADA',
    }).success).toBe(false)
  })

  it('no admite relaciones antiguas en propuesta ni campos generados en evidencias', () => {
    expect(proposalCreateSchema.safeParse({
      plan_id: 1,
      codigo: 'SEG-1',
      titulo: 'Seguridad ciudadana',
      resumen: 'Descripción',
      candidato_id: 2,
    }).success).toBe(false)
    expect(proposalEvidenceCreateSchema.safeParse({
      propuesta_id: 1,
      fuente_id: 2,
      extracto_literal: 'Extracto',
      unicidad_principal: 1,
    }).success).toBe(false)
  })

  it('exige exactamente una entidad afectada por conflicto', () => {
    const base = { descripcion_conflicto: 'Dos documentos discrepan.' }
    expect(documentaryConflictCreateSchema.safeParse({ ...base, plan_id: 1 }).success).toBe(true)
    expect(documentaryConflictCreateSchema.safeParse(base).success).toBe(false)
    expect(documentaryConflictCreateSchema.safeParse({ ...base, plan_id: 1, candidato_id: 2 }).success).toBe(false)
  })

  it('no inventa una validación de URL que no existe en el DDL de fuentes', () => {
    expect(sourceCreateSchema.safeParse({
      naturaleza: 'TERCERO',
      titulo: 'Referencia',
      url_original: 'urn:registro:referencia',
    }).success).toBe(true)
  })
})
