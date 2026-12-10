import { describe, expect, it } from 'vitest'
import { collectionFiles } from '../importer/v2Schemas.js'
import { topicCatalog } from '../importer/topicCatalog.js'
import { promoteApprovedPlanDraft } from './planPromotion.js'

function emptyCorpus() {
  const corpus = Object.fromEntries(
    Object.keys(collectionFiles).map((name) => [name, []]),
  ) as Record<string, unknown>
  corpus.temas = topicCatalog.map((topic) => ({ ...topic }))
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
    tiene_meta: true,
    tiene_plazo: true,
    tiene_presupuesto: false,
    meta_texto: null,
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
    temas: topicCatalog.map((topic) => ({ ...topic })),
    propuesta_tema: [
      {
        externalId: 'relacion:aprobada',
        propuesta_ref: approvedProposal.externalId,
        tema_ref: 'tema:catalogo:salud',
        es_principal: true,
      },
      {
        externalId: 'relacion:pendiente',
        propuesta_ref: unapprovedProposal.externalId,
        tema_ref: 'tema:catalogo:educacion',
        es_principal: true,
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
    expect(first.data.temas.map(({ externalId }) => externalId)).toEqual(
      topicCatalog.map(({ externalId }) => externalId),
    )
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

  it('limita la validación del corpus existente al alcance de planes', () => {
    const corpus = emptyCorpus()
    corpus.candidato_declaraciones = [{ registro_malformado: true }]

    expect(() => promoteApprovedPlanDraft(corpus, planDraft(), pageEvidence))
      .toThrow('candidato_declaraciones.json')

    const result = promoteApprovedPlanDraft(
      corpus,
      planDraft(),
      pageEvidence,
      {},
      { scope: 'planes' },
    )

    expect(result.data.propuestas.map(({ externalId }) => externalId))
      .toEqual(['propuesta:aprobada'])
    expect(result.data.candidato_declaraciones).toEqual([])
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

  it('reconstruye citas casi literales y vuelve a verificar el resumen con la cita corregida', () => {
    const draft = planDraft()
    draft.propuestas = draft.propuestas.map((proposal) => ({
      ...proposal,
      cita_textual: proposal.cita_textual.replace('reducir', 'disminuir'),
      resumen_conciso: 'La propuesta reduce en 20 por ciento los tiempos de espera.',
    }))

    const result = promoteApprovedPlanDraft(emptyCorpus(), draft, pageEvidence)

    expect(result.verificationReport.proposalsVerified).toBe(2)
    expect(result.verificationReport.proposalsReconstructed).toBe(2)
    expect(result.data.propuestas[0]!.cita_textual).toBe(pageEvidence[0]!.text)
    expect(result.verificationReport.proposals[0]!.citaReconstruida).toMatchObject({
      motivo: 'cita reconstruida',
      citaLiteral: pageEvidence[0]!.text,
    })
  })

  it('deduplica corpus y borrador, redirigiendo también las relaciones a la propuesta elegida', () => {
    const draft = planDraft()
    const corpus = emptyCorpus()
    const existingProposal = {
      ...draft.propuestas[0],
      externalId: 'propuesta:corpus:duplicada',
      cita_textual: 'El plan propone reducir en 20 por ciento los tiempos de espera.',
      titulo_corto: draft.propuestas[0]!.titulo_corto,
    }
    Object.assign(corpus, {
      planes_gobierno: draft.planes_gobierno,
      propuestas: [existingProposal],
      temas: topicCatalog.map((topic) => ({ ...topic })),
      propuesta_tema: [{
        externalId: 'relacion:corpus:duplicada',
        propuesta_ref: existingProposal.externalId,
        tema_ref: 'tema:catalogo:salud',
        es_principal: true,
      }],
      propuesta_acciones: [{
        externalId: 'accion:corpus:duplicada',
        propuesta_ref: existingProposal.externalId,
        orden: 1,
        descripcion: 'Acción previa.',
      }],
    })

    const result = promoteApprovedPlanDraft(corpus, draft, pageEvidence)

    expect(result.data.propuestas.map(({ externalId }) => externalId)).toEqual([
      'propuesta:aprobada',
    ])
    expect(result.data.propuesta_tema.map(({ propuesta_ref }) => propuesta_ref)).toEqual([
      'propuesta:aprobada',
    ])
    expect(result.data.propuesta_acciones.map(({ propuesta_ref, descripcion }) => ({
      propuesta_ref,
      descripcion,
    }))).toEqual([{
      propuesta_ref: 'propuesta:aprobada',
      descripcion: 'Acción aprobada.',
    }])
    expect(result.verificationReport.duplicateProposalsDiscarded).toBe(1)
  })

  it('incorpora y verifica propuestas del borrador v1 con sus relaciones', () => {
    const legacyProposal = {
      titulo_corto: 'Atención ciudadana',
      resumen_conciso: 'El plan propone habilitar módulos de atención ciudadana.',
      cita_textual: 'El plan propone habilitar módulos de atención ciudadana en las provincias del país.',
      pagina_pdf_inicio: 3,
      seccion_documento: 'Dimensión social',
      meta_texto: null,
      temas: [{ dimension: 'SOCIAL', nombre: 'Inseguridad' }],
      acciones: ['Habilitar módulos de atención ciudadana.'],
      indicadores: [],
      tiene_meta: false,
      tiene_plazo: false,
      tiene_presupuesto: false,
      tiene_responsable: false,
    }
    const evidence = [
      ...pageEvidence,
      {
        page: 3,
        text: legacyProposal.cita_textual,
      },
    ]
    const corpus = emptyCorpus()

    const result = promoteApprovedPlanDraft(corpus, planDraft(), evidence, {}, {
      legacyProposals: [legacyProposal],
      legacyPages: [3],
    })
    const legacyReport = result.verificationReport.proposals.find(
      ({ origen }) => origen === 'v1',
    )

    expect(legacyReport).toMatchObject({ verificada: true, pagina: 3 })
    expect(result.data.propuestas).toHaveLength(2)
    expect(result.data.propuesta_acciones.some(
      ({ descripcion }) => descripcion === 'Habilitar módulos de atención ciudadana.',
    )).toBe(true)
  })
})
