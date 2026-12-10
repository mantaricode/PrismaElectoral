import { describe, expect, it } from 'vitest'
import {
  candidateQuerySchema,
  comparisonRequestSchema,
  entityIdParamsSchema,
  organizationQuerySchema,
  partyPlanQuerySchema,
  sourceCatalogQuerySchema,
} from './databaseSchemas.js'

describe('esquemas de validación de la API de lectura', () => {
  it('valida consultas de candidatos y rechaza parámetros desconocidos o repetidos', () => {
    expect(candidateQuerySchema.parse({ search: 'Persona' })).toEqual({ search: 'Persona' })
    expect(candidateQuerySchema.safeParse({ search: ' ' }).success).toBe(false)
    expect(candidateQuerySchema.safeParse({ page: 2 }).success).toBe(false)
  })

  it('valida ids positivos y rechaza valores no numéricos', () => {
    expect(entityIdParamsSchema.parse({ id: '12' })).toEqual({ id: 12 })
    expect(entityIdParamsSchema.safeParse({ id: '0' }).success).toBe(false)
    expect(entityIdParamsSchema.safeParse({ id: 'x' }).success).toBe(false)
  })

  it('limita filtros de planes y organización a dimensiones y cargos del esquema', () => {
    expect(partyPlanQuerySchema.parse({ dimension: 'SOCIAL', topicId: '4' })).toEqual({
      dimension: 'SOCIAL',
      topicId: 4,
    })
    expect(partyPlanQuerySchema.safeParse({ dimension: 'POLITICA' }).success).toBe(false)
    expect(organizationQuerySchema.safeParse({ cargo: 'SENADOR', distritoId: '2' }).success).toBe(true)
    expect(organizationQuerySchema.safeParse({ cargo: 'ALCALDE' }).success).toBe(false)
  })

  it('admite categorías de fuentes oficiales y terciarias', () => {
    expect(sourceCatalogQuerySchema.parse({ category: 'TERCIARIA' })).toMatchObject({
      category: 'TERCIARIA',
      page: 1,
      limit: 20,
    })
    expect(sourceCatalogQuerySchema.safeParse({ category: 'INTERNA' }).success).toBe(false)
  })

  it('exige exactamente dos partidos, temas únicos y al menos un tema', () => {
    expect(comparisonRequestSchema.safeParse({ partyIds: [1, 2], topicIds: [3] }).success).toBe(true)
    expect(comparisonRequestSchema.safeParse({ partyIds: [1], topicIds: [3] }).success).toBe(false)
    expect(comparisonRequestSchema.safeParse({ partyIds: [1, 2, 3], topicIds: [3] }).success).toBe(false)
    expect(comparisonRequestSchema.safeParse({ partyIds: [1, 2, 3, 4], topicIds: [3] }).success).toBe(false)
    expect(comparisonRequestSchema.safeParse({ partyIds: [1, 1], topicIds: [3] }).success).toBe(false)
    expect(comparisonRequestSchema.safeParse({ partyIds: [1, 2], topicIds: [] }).success).toBe(false)
    expect(comparisonRequestSchema.safeParse({ partyIds: [1, 2], topicIds: [3, 3] }).success).toBe(false)
  })
})
