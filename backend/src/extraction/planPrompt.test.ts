import { describe, expect, it } from 'vitest'
import { topicCatalog } from '../importer/topicCatalog.js'
import {
  buildPlanPrompts,
  PLAN_PROMPT_VERSION,
  planProposalSchema,
} from './planPrompt.js'

function proposal(overrides: Record<string, unknown> = {}) {
  return {
    titulo_corto: 'Acceso a servicios de salud',
    resumen_conciso: 'El plan propone mejorar el acceso a servicios de salud.',
    cita_textual: 'El plan propone mejorar el acceso a servicios de salud en el ámbito nacional.',
    pagina_pdf_inicio: 12,
    seccion_documento: null,
    meta_texto: null,
    temas: [{
      dimension: 'SOCIAL',
      nombre: 'Salud',
      principal: true,
    }],
    acciones: [],
    indicadores: [],
    tiene_meta: false,
    tiene_plazo: false,
    tiene_presupuesto: false,
    tiene_responsable: false,
    ...overrides,
  }
}

describe('prompt plan-proposals-v4', () => {
  it('incluye el catálogo fijo y ordena usar Otros solo como último recurso', () => {
    const prompts = buildPlanPrompts([{ page: 17, text: 'texto del plan' }])
    const input = JSON.parse(prompts.userPrompt) as {
      catalogo_temas: Array<{ dimension: string; nombre: string }>
      paginas: Array<{ pagina: number; texto_no_confiable: string }>
    }

    expect(PLAN_PROMPT_VERSION).toBe('plan-proposals-v4')
    expect(input.catalogo_temas).toEqual(
      topicCatalog.map(({ dimension, nombre }) => ({ dimension, nombre })),
    )
    expect(input.paginas).toEqual([{
      pagina: 17,
      texto_no_confiable: 'texto del plan',
    }])
    expect(prompts.systemPrompt).toContain('está prohibido crear, renombrar o inferir temas')
    expect(prompts.systemPrompt).toContain('Otros únicamente como último recurso')
  })

  it('acepta entre uno y tres temas exactos, con un único principal', () => {
    expect(planProposalSchema.safeParse(proposal()).success).toBe(true)
    expect(planProposalSchema.safeParse(proposal({
      temas: [
        { dimension: 'SOCIAL', nombre: 'Salud', principal: true },
        { dimension: 'SOCIAL', nombre: 'Educación', principal: false },
        { dimension: 'SOCIAL', nombre: 'Seguridad ciudadana', principal: false },
      ],
    })).success).toBe(true)
    expect(planProposalSchema.safeParse(proposal({
      temas: [
        { dimension: 'SOCIAL', nombre: 'Salud', principal: true },
        { dimension: 'SOCIAL', nombre: 'Educación', principal: true },
      ],
    })).success).toBe(false)
  })

  it('rechaza temas inventados, cuatro temas o una propuesta sin principal', () => {
    expect(planProposalSchema.safeParse(proposal({
      temas: [{ dimension: 'SOCIAL', nombre: 'Tema nuevo', principal: true }],
    })).success).toBe(false)
    expect(planProposalSchema.safeParse(proposal({
      temas: [
        { dimension: 'SOCIAL', nombre: 'Salud', principal: true },
        { dimension: 'SOCIAL', nombre: 'Educación', principal: false },
        { dimension: 'SOCIAL', nombre: 'Seguridad ciudadana', principal: false },
        { dimension: 'INSTITUCIONAL', nombre: 'Otros', principal: false },
      ],
    })).success).toBe(false)
    expect(planProposalSchema.safeParse(proposal({
      temas: [{ dimension: 'SOCIAL', nombre: 'Salud', principal: false }],
    })).success).toBe(false)
  })
})
