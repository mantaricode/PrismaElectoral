import { describe, expect, it } from 'vitest'
import { collectionFiles } from '../importer/v2Schemas.js'
import { promoteApprovedPlanDraft } from './planPromotion.js'

function emptyCorpus() {
  const corpus = Object.fromEntries(
    Object.keys(collectionFiles).map((name) => [name, []]),
  ) as Record<string, unknown>
  corpus.fuentes = [{
    externalId: 'fuente:jne-plan-sicreo-2026',
    nombre: 'Jurado Nacional de Elecciones (JNE)',
    categoria: 'OFICIAL',
    subtipo: 'PLAN DE GOBIERNO',
    url_principal: 'https://plataformaelectoral.jne.gob.pe/',
  }]
  corpus.partidos = [{
    externalId: 'partido:sicreo',
    nombre_oficial: 'Partido Político SíCreo',
    siglas: null,
  }]
  return corpus
}

function planDraft() {
  const approvedProposal = {
    externalId: 'propuesta:aprobada',
    plan_ref: 'plan:sicreo:2026-2031',
    titulo_corto: 'Propuesta aprobada',
    resumen_conciso: 'Resumen sustentado.',
    cita_textual: 'Cita textual.',
    pagina_pdf_inicio: 2,
    verificada: true,
  }
  const unapprovedProposal = {
    ...approvedProposal,
    externalId: 'propuesta:pendiente',
    titulo_corto: 'Propuesta pendiente',
    verificada: false,
  }
  return {
    planes_gobierno: [{
      externalId: 'plan:sicreo:2026-2031',
      partido_ref: 'partido:sicreo',
      periodo: '2026-2031',
      url_pdf: 'documents/planes/Plan de Gobierno - Si Creo.pdf',
      total_paginas: 10,
      fuente_ref: 'fuente:jne-plan-sicreo-2026',
    }],
    propuestas: [approvedProposal, unapprovedProposal],
    temas: [
      { externalId: 'tema:social:salud', dimension: 'SOCIAL', nombre: 'Salud' },
      { externalId: 'tema:social:educacion', dimension: 'SOCIAL', nombre: 'Educación' },
    ],
    propuesta_tema: [
      {
        externalId: 'relacion:aprobada',
        propuesta_ref: approvedProposal.externalId,
        tema_ref: 'tema:social:salud',
      },
      {
        externalId: 'relacion:pendiente',
        propuesta_ref: unapprovedProposal.externalId,
        tema_ref: 'tema:social:educacion',
      },
    ],
    propuesta_acciones: [
      {
        externalId: 'accion:aprobada',
        propuesta_ref: approvedProposal.externalId,
        orden: 1,
        descripcion: 'Acción aprobada.',
      },
      {
        externalId: 'accion:pendiente',
        propuesta_ref: unapprovedProposal.externalId,
        orden: 1,
        descripcion: 'Acción pendiente.',
      },
    ],
    propuesta_indicadores: [],
  }
}

describe('promoción de borradores de planes', () => {
  it('promueve solo propuestas aprobadas y sus relaciones, de forma idempotente', () => {
    const first = promoteApprovedPlanDraft(emptyCorpus(), planDraft())
    const second = promoteApprovedPlanDraft(first.data, planDraft())

    expect(first.data.propuestas.map(({ externalId }) => externalId)).toEqual(['propuesta:aprobada'])
    expect(first.data.propuesta_tema.map(({ externalId }) => externalId)).toEqual(['relacion:aprobada'])
    expect(first.data.propuesta_acciones.map(({ externalId }) => externalId)).toEqual(['accion:aprobada'])
    expect(first.data.temas.map(({ externalId }) => externalId)).toEqual(['tema:social:salud'])
    expect(second.addedCounts).toEqual({
      planes_gobierno: 0,
      propuestas: 0,
      temas: 0,
      propuesta_tema: 0,
      propuesta_acciones: 0,
      propuesta_indicadores: 0,
    })
  })

  it('no modifica el corpus si no hay propuestas con verificada=true', () => {
    const draft = planDraft()
    draft.propuestas = draft.propuestas.map((proposal) => ({ ...proposal, verificada: false }))

    expect(() => promoteApprovedPlanDraft(emptyCorpus(), draft))
      .toThrow('No hay propuestas con verificada=true; no se modificó el corpus.')
  })
})
