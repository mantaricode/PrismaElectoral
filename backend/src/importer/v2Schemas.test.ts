import { describe, expect, it, vi } from 'vitest'
import { runCorpusMode } from './runCorpusMode.js'
import { collectionSchemas, validateCorpusData, type CollectionName } from './v2Schemas.js'

function emptyCorpus() {
  const raw: Record<string, unknown> = {}
  for (const name of Object.keys(collectionSchemas) as CollectionName[]) raw[name] = []
  return raw
}

describe('esquemas e importación del corpus nuevo', () => {
  it('valida una colección vacía por cada tabla del esquema', () => {
    const parsed = validateCorpusData(emptyCorpus())

    expect(parsed.errors).toEqual([])
    expect(Object.keys(collectionSchemas)).toHaveLength(19)
    expect(Object.keys(parsed.data)).toHaveLength(19)
  })

  it('bloquea cualquier dato personal de un candidato pendiente antes de apply', async () => {
    const raw = emptyCorpus()
    raw.candidatos = [{
      externalId: 'candidato:formula-uno',
      nombres_completos: 'Persona de prueba',
      verificado: false,
    }]
    const apply = vi.fn()

    const result = await runCorpusMode('apply', raw, { apply })

    expect(result.status).toBe('FAILED')
    expect(result.writesPerformed).toBe(false)
    expect(result.validation.pendingCandidates).toEqual([
      'candidato:formula-uno — Persona de prueba',
    ])
    expect(apply).not.toHaveBeenCalled()
  })

  it('permite apply solo después de marcar explícitamente verificado=true', async () => {
    const raw = emptyCorpus()
    raw.candidatos = [{
      externalId: 'candidato:formula-uno',
      nombres_completos: 'Persona de prueba',
      verificado: true,
    }]
    const apply = vi.fn().mockResolvedValue({
      mode: 'apply',
      counts: {},
      total: 1,
      status: 'COMPLETED',
    })

    const result = await runCorpusMode('apply', raw, { apply })

    expect(result.status).toBe('COMPLETED')
    expect(result.writesPerformed).toBe(true)
    expect(apply).toHaveBeenCalledTimes(1)
  })

  it('exige periodo, distrito y numero_lista en los planes y postulaciones', () => {
    const invalidPlan = collectionSchemas.planes_gobierno.safeParse([{
      externalId: 'plan:uno',
      partido_ref: 'partido:uno',
      url_pdf: 'documents/planes/plan.pdf',
    }])
    const invalidApplication = collectionSchemas.postulaciones.safeParse([{
      externalId: 'postulacion:uno',
      candidato_ref: 'candidato:uno',
      partido_ref: 'partido:uno',
      cargo: 'PRESIDENTE',
    }])

    expect(invalidPlan.success).toBe(false)
    expect(invalidApplication.success).toBe(false)
  })

  it('rechaza DNI en el JSON de candidatos', () => {
    const result = collectionSchemas.candidatos.safeParse([{
      externalId: 'candidato:uno',
      nombres_completos: 'Persona de prueba',
      dni: 'dato-privado',
    }])

    expect(result.success).toBe(false)
  })

  it('simula los conteos sin ejecutar apply', async () => {
    const raw = emptyCorpus()
    raw.fuentes = [{
      externalId: 'fuente:registro',
      nombre: 'Registro de prueba',
      categoria: 'OFICIAL',
      subtipo: 'PORTAL',
      url_principal: 'https://example.test/registro',
    }]
    const apply = vi.fn()

    const result = await runCorpusMode('dry-run', raw, { apply })

    expect(result.status).toBe('SIMULATED')
    expect(result.writesPerformed).toBe(false)
    expect(apply).not.toHaveBeenCalled()
  })
})
