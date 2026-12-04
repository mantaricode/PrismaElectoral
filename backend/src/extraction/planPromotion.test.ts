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
  const citation = 'El plan propone reducir en 20 por ciento los tiempos de espera durante el año 2028 mediante un sistema público de seguimiento.'
  const approvedProposal = {
    externalId: 'propuesta:aprobada',
    plan_ref: 'plan:sicreo:2026-2031',
    titulo_corto: 'Propuesta aprobada',
    resumen_conciso: 'La propuesta reduce en 20 por ciento los tiempos de espera.',
    cita_textual: citation,
    pagina_pdf_inicio: 2,
    verificada: true,
    verificacion: 'AUTOMATICA',
    meta_texto: null,
    tiene_meta: true,
    tiene_plazo: true,
    tiene_presupuesto: false,
  }
  const unapprovedProposal = {
    ...approvedProposal,
    externalId: 'propuesta:pendiente',
    titulo_corto: 'Propuesta pendiente',
    resumen_conciso: 'La propuesta reduce en 30 por ciento los tiempos de espera.',
    verificada: false,
    verificacion: null,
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

const pageEvidence = [{
  page: 2,
  text: 'El plan propone reducir en 20 por ciento los tiempos de espera durante el año 2028 mediante un sistema público de seguimiento.',
}]

describe('promoción de borradores de planes', () => {
  it('promueve las propuestas verificadas automáticamente y sus relaciones, de forma idempotente', () => {
    const first = promoteApprovedPlanDraft(emptyCorpus(), planDraft(), pageEvidence)
    const second = promoteApprovedPlanDraft(first.data, planDraft(), pageEvidence)

    expect(first.data.propuestas.map(({ externalId }) => externalId)).toEqual(['propuesta:aprobada'])
    expect(first.data.propuestas[0]).toMatchObject({
      verificada: true,
      verificacion: 'AUTOMATICA',
    })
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
    expect(first.verificationReport).toMatchObject({
      proposalsChecked: 2,
      proposalsVerified: 1,
      proposalsRejected: 1,
    })
  })

  it('rechaza propuestas cuya cifra no aparece en la cita ni en la página', () => {
    const draft = planDraft()
    draft.propuestas = draft.propuestas.map((proposal) => ({
      ...proposal,
      resumen_conciso: 'La propuesta reduce en 99 por ciento los tiempos de espera.',
    }))

    const result = promoteApprovedPlanDraft(emptyCorpus(), draft, pageEvidence)
    expect(result.verificationReport.proposalsVerified).toBe(0)
    expect(result.verificationReport.proposalsRejected).toBe(2)
  })

  it('corrige la página al promover solo si la cita aparece en una página única del bloque', () => {
    const draft = planDraft()
    const scopes = Object.fromEntries(
      draft.propuestas.map(({ externalId }) => [externalId, [2, 3]]),
    )
    const evidence = [
      { page: 2, text: 'Otra información del plan.' },
      { page: 3, text: pageEvidence[0]!.text },
    ]

    const result = promoteApprovedPlanDraft(emptyCorpus(), draft, evidence, scopes)

    expect(result.data.propuestas[0]).toMatchObject({
      externalId: 'propuesta:aprobada',
      pagina_pdf_inicio: 3,
      verificada: true,
    })
    expect(result.verificationReport.proposalsPageCorrected).toBe(2)
    expect(result.verificationReport.proposals[0]).toMatchObject({
      pagina: 3,
      paginaOriginal: 2,
      paginaCorregida: { de: 2, a: 3, motivo: 'página corregida' },
    })
  })

  it('rechaza la corrección al promover si la cita aparece en varias páginas del bloque', () => {
    const draft = planDraft()
    const scopes = Object.fromEntries(
      draft.propuestas.map(({ externalId }) => [externalId, [2, 3, 4]]),
    )
    const evidence = [
      { page: 2, text: 'Otra información del plan.' },
      { page: 3, text: pageEvidence[0]!.text },
      { page: 4, text: pageEvidence[0]!.text },
    ]

    const result = promoteApprovedPlanDraft(emptyCorpus(), draft, evidence, scopes)

    expect(result.verificationReport.proposalsVerified).toBe(0)
    expect(result.verificationReport.proposals[0]!.motivos.join(' ')).toContain(
      'aparece en varias páginas del bloque (3, 4)',
    )
  })
})
