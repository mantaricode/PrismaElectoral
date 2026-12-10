import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { pageEvidence, isPageEvidenceSupported } from './pageEvidence.js'
import { citationAppearsOnPage, markPageText, shouldStopForPossibleScans } from './pdfText.js'
import {
  groupPages,
  planPageGroupSplit,
  planPreflight,
  scanReport,
  verifyQuoteOnPage,
} from './extractionSupport.js'
import { parseBlockSelection } from './planResume.js'
import { MAX_BLOCK_REQUESTS, PLAN_REQUEST_RETRY_BUDGET } from './aiJson.js'

describe('evidencia y texto extraído por página', () => {
  it('normaliza tildes, mayúsculas, guiones de final de línea y espacios solo al comparar', () => {
    expect(citationAppearsOnPage(
      'La REPRESENTACIÓN\n política',
      'La represen-\ntación    política',
    )).toBe(true)
  })

  it('mantiene la cita original y rechaza una cita que no está en la página', () => {
    const original = 'La Educación se amplía.'
    expect(citationAppearsOnPage(original, 'la educa-\nción se amplía.')).toBe(true)
    expect(citationAppearsOnPage('La educación se reduce.', original)).toBe(false)
    expect(original).toBe('La Educación se amplía.')
  })

  it('acepta un rubro ausente solo con valor, página y cita en null', () => {
    const schema = pageEvidence(z.string())
    const parsed = schema.safeParse({ valor: null, pagina: null, cita: null })
    expect(parsed.success).toBe(true)
  })

  it('rechaza un dato sin página o una página sin dato', () => {
    const schema = pageEvidence(z.string())
    expect(schema.safeParse({ valor: 'Dato', pagina: null, cita: 'Dato' }).success).toBe(false)
    expect(schema.safeParse({ valor: null, pagina: 2, cita: 'Dato' }).success).toBe(false)
  })

  it('no considera demostrable un valor null y valida citas con la página fuente', () => {
    const pages = [markPageText(`La trayectoria laboral comprende 2010 a 2015.${' contexto'.repeat(15)}`, 1)]
    expect(isPageEvidenceSupported({ valor: null, pagina: null, cita: null }, pages)).toBe(true)
    expect(isPageEvidenceSupported({ valor: 'Trayectoria inexistente', pagina: 1, cita: 'Dato no presente' }, pages)).toBe(false)
    expect(isPageEvidenceSupported({ valor: '2010', pagina: 1, cita: '2010 a 2015' }, pages)).toBe(true)
  })

  it('marca texto menor a 100 caracteres y detiene solo cuando supera el 20 %', () => {
    const flagged = markPageText('x'.repeat(99), 1)
    const readable = markPageText('x'.repeat(100), 2)
    expect(flagged.possibleScan).toBe(true)
    expect(readable.possibleScan).toBe(false)
    expect(shouldStopForPossibleScans([flagged, readable, readable, readable, readable])).toBe(false)
    expect(shouldStopForPossibleScans([flagged, flagged, readable, readable, readable])).toBe(true)
    expect(scanReport([flagged], 'scan.pdf').possibleScanPages[0]?.detail).toBe('sin texto extraíble')
  })

  it('excluye las páginas marcadas de extracción y verificación de citas', () => {
    const flagged = markPageText('Texto corto', 1)
    const readable = markPageText('Texto verificable. '.repeat(8), 2)

    expect(groupPages([flagged, readable]).flat().map(({ page }) => page)).toEqual([2])
    expect(verifyQuoteOnPage('Texto corto', 1, [flagged, readable])).toBe(false)
  })

  it('divide solo el bloque autorizado de Progresemos en grupos de 3 y 2 páginas', () => {
    const pages = Array.from({ length: 60 }, (_, index) =>
      markPageText(`Page ${index + 1} ${'x'.repeat(100)}`, index + 1))
    const split = planPageGroupSplit('partido:progresemos')
    const groups = groupPages(pages, 5, split)

    expect(groups).toHaveLength(13)
    expect(groups[11]?.map(({ page }) => page)).toEqual([56, 57, 58])
    expect(groups[12]?.map(({ page }) => page)).toEqual([59, 60])
    expect(planPageGroupSplit('partido:apra')).toBeUndefined()
  })

  it('previsualiza bloques y llamadas máximas usando solo páginas legibles', () => {
    const pages = [
      markPageText('x'.repeat(100), 1),
      markPageText('x'.repeat(100), 2),
      markPageText('x'.repeat(100), 3),
      markPageText('x'.repeat(100), 4),
      markPageText('x'.repeat(100), 5),
      markPageText('x'.repeat(100), 6),
      markPageText('x'.repeat(99), 7),
    ]

    expect(planPreflight(pages, 'plan.pdf', 3)).toMatchObject({
      totalPages: 7,
      possibleScanCount: 1,
      bloques: 2,
      llamadasMaximas: 6,
      paginasNumeradasPor: 'posición en el visor PDF, empezando en 1',
    })
  })

  it('incluye en el preflight los reintentos de saturación y validación', () => {
    const pages = Array.from({ length: 6 }, (_, index) =>
      markPageText(`Page ${index + 1} ${'x'.repeat(100)}`, index + 1))

    expect(PLAN_REQUEST_RETRY_BUDGET).toMatchObject({
      initialCalls: 1,
      serviceUnavailable503Retries: 3,
      validationRetries: 2,
      maxCallsPerRequest: 6,
    })
    expect(planPreflight(pages, 'partido.pdf', MAX_BLOCK_REQUESTS)).toMatchObject({
      bloques: 2,
      llamadasMaximas: 12,
    })
  })

  it('previsualiza solo el bloque elegido y sus páginas de visor', () => {
    const pages = Array.from({ length: 11 }, (_, index) =>
      markPageText(`Page ${index + 1} ${'x'.repeat(100)}`, index + 1))
    const report = planPreflight(pages, 'plan.pdf', 4, [3])

    expect(report.bloquesSeleccionados).toMatchObject([{
      bloque: 3,
      paginas: [11],
      caracteresTextoPDF: pages[10]!.text.length,
    }])
    expect(report.llamadasMaximas).toBe(4)
  })

  it('selecciona bloques por índice y rechaza valores inválidos', () => {
    expect(parseBlockSelection('3,1', 4)).toEqual([1, 3])
    expect(parseBlockSelection(undefined, 3)).toEqual([1, 2, 3])
    expect(() => parseBlockSelection('0', 4)).toThrow('--blocks requiere números positivos')
    expect(() => parseBlockSelection('1,1', 4)).toThrow('--blocks no puede repetir')
    expect(() => parseBlockSelection('5', 4)).toThrow('--blocks excede el total')
  })
})
