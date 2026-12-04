import { describe, expect, it } from 'vitest'
import {
  CITATION_RECONSTRUCTION_THRESHOLD,
  findClosestCitationWindow,
  resolveCitationPage,
  verifyPlanProposal,
  type ProposalEvidenceInput,
} from './planVerification.js'

const pageText = 'El plan propone reducir en 20 por ciento los tiempos de espera durante el año 2028 mediante un sistema de seguimiento público.'

function proposal(overrides: Partial<ProposalEvidenceInput> = {}): ProposalEvidenceInput {
  return {
    cita_textual: pageText,
    pagina_pdf_inicio: 12,
    resumen_conciso: 'La propuesta reduce en 20 por ciento los tiempos de espera.',
    meta_texto: null,
    tiene_meta: true,
    tiene_plazo: true,
    tiene_presupuesto: false,
    ...overrides,
  }
}

describe('verificación automática de propuestas', () => {
  it('corrige la página solo cuando la cita aparece en una página única del bloque', () => {
    expect(resolveCitationPage('cita literal', 12, [
      { page: 12, text: 'otra página' },
      { page: 13, text: 'Una cita literal aparece aquí.' },
    ])).toEqual({ status: 'CORRECTED', page: 13, matchingPages: [13] })
  })

  it('reconstruye una cita casi literal con una ventana literal de la página', () => {
    const source = 'El plan propone reducir en 20 por ciento los tiempos de espera durante el año 2028 mediante un sistema de seguimiento público.'
    const modelCitation = source.replace('reducir', 'disminuir')
    const match = findClosestCitationWindow(modelCitation, source)

    expect(match?.citation).toBe(source)
    expect(match?.similarity).toBeGreaterThanOrEqual(CITATION_RECONSTRUCTION_THRESHOLD)
  })

  it('no considera reconstruible una cita con similitud inferior a 0.95', () => {
    const source = 'El plan propone reducir en 20 por ciento los tiempos de espera durante el año 2028 mediante un sistema de seguimiento público.'
    const modelCitation = source.replace(
      'reducir en 20 por ciento los tiempos de espera',
      'aumentar de forma considerable los servicios de salud',
    )
    const match = findClosestCitationWindow(modelCitation, source)

    expect(match?.similarity).toBeLessThan(CITATION_RECONSTRUCTION_THRESHOLD)
  })

  it('no corrige una cita que aparece en varias páginas o en ninguna', () => {
    expect(resolveCitationPage('cita literal', 12, [
      { page: 12, text: 'otra página' },
      { page: 13, text: 'Una cita literal aparece aquí.' },
      { page: 14, text: 'Otra cita literal aparece aquí.' },
    ])).toEqual({ status: 'AMBIGUOUS', page: null, matchingPages: [13, 14] })
    expect(resolveCitationPage('cita ausente', 12, [
      { page: 12, text: 'otra página' },
    ])).toEqual({ status: 'NOT_FOUND', page: null, matchingPages: [] })
  })

  it('conserva la página indicada cuando la cita ya aparece en ella', () => {
    expect(resolveCitationPage('cita literal', 12, [
      { page: 12, text: 'Una cita literal aparece aquí.' },
      { page: 13, text: 'Otra cita literal aparece aquí.' },
    ])).toEqual({ status: 'MATCH', page: 12, matchingPages: [12] })
  })

  it('aprueba citas literales extensas y cifras respaldadas', () => {
    const result = verifyPlanProposal(proposal(), pageText)

    expect(result.verified).toBe(true)
    expect(result.verificacion).toBe('AUTOMATICA')
    expect(result.reasons).toEqual([])
  })

  it('rechaza una cifra inventada en el resumen', () => {
    const result = verifyPlanProposal(
      proposal({ resumen_conciso: 'La propuesta reduce en 30 por ciento los tiempos de espera.' }),
      pageText,
    )

    expect(result.verified).toBe(false)
    expect(result.reasons.join(' ')).toContain('"30 por ciento"')
  })

  it('normaliza porcentajes escritos con signo, palabras, cero y separadores decimales', () => {
    const evidence = 'El plan fija cero por ciento de IGV y una cobertura de 71,1 por ciento.'
    const result = verifyPlanProposal(
      proposal({
        cita_textual: evidence,
        resumen_conciso: 'El plan fija 0% de IGV y una cobertura de 71.1%.',
        tiene_meta: false,
        tiene_plazo: false,
      }),
      evidence,
    )

    expect(result.verified).toBe(true)
    expect(result.reasons).toEqual([])
  })

  it('permite cifras del resumen respaldadas por meta_texto y presentes en la página', () => {
    const supportingPage = 'El plan propone un sistema público de seguimiento y atención ciudadana. La meta es reducir en 20 por ciento los tiempos durante 2028.'
    const result = verifyPlanProposal(
      proposal({
        cita_textual: 'El plan propone un sistema público de seguimiento y atención ciudadana.',
        resumen_conciso: 'La meta es reducir en 20 por ciento las demoras.',
        meta_texto: 'Reducir en 20 por ciento los tiempos de espera durante 2028.',
        tiene_meta: false,
        tiene_plazo: false,
      }),
      supportingPage,
    )

    expect(result.verified).toBe(true)
  })

  it('rechaza citas ausentes o de menos de ocho palabras', () => {
    const absent = verifyPlanProposal(proposal(), 'Texto distinto de la página.')
    const short = verifyPlanProposal(proposal({ cita_textual: 'Reducir demoras durante 2028.' }), pageText)

    expect(absent.reasons).toContain('La cita textual no aparece en la página indicada.')
    expect(short.reasons).toContain('La cita textual tiene menos de 8 palabras.')
  })

  it('normaliza marcas sin evidencia numérica y conserva la verificación si el resto pasa', () => {
    const result = verifyPlanProposal(
      proposal({
        cita_textual: 'El plan propone un sistema público de seguimiento y atención ciudadana.',
        resumen_conciso: 'El plan propone un sistema público de seguimiento ciudadano.',
        tiene_meta: true,
        tiene_plazo: false,
        tiene_presupuesto: true,
      }),
      'El plan propone un sistema público de seguimiento y atención ciudadana.',
    )

    expect(result.verified).toBe(true)
    expect(result.verificacion).toBe('AUTOMATICA')
    expect(result.proposal.tiene_meta).toBe(false)
    expect(result.proposal.tiene_presupuesto).toBe(false)
    expect(result.reasons).toEqual([])
  })
})
