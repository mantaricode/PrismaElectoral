import { describe, expect, it, vi } from 'vitest'
import {
  ImportEngine,
  type ImportIdentity,
  type ImportRepository,
  type ImportTransactionProvider,
} from './importTransaction.js'

function fixtureRepository(overrides: Partial<ImportRepository> = {}): ImportRepository {
  return {
    resolveExternalIdentity: vi.fn(async (): Promise<ImportIdentity> => ({
      collection: 'partidos',
      externalId: 'partido:test',
      source: 'unknown',
    })),
    resolveForeignKey: vi.fn(async () => undefined),
    insert: vi.fn(async (): Promise<ImportIdentity> => ({
      collection: 'partidos',
      externalId: 'partido:test',
      internalId: 10,
      source: 'natural_key',
    })),
    update: vi.fn(async () => undefined),
    skip: vi.fn(async () => undefined),
    ...overrides,
  }
}

function fixtureProvider(transactionOverrides: Partial<{
  begin(): Promise<void>
  commit(): Promise<void>
  rollback(): Promise<void>
  release(): Promise<void>
}> = {}) {
  const transaction = {
    begin: vi.fn(async () => undefined),
    commit: vi.fn(async () => undefined),
    rollback: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    ...transactionOverrides,
  }
  const provider: ImportTransactionProvider = {
    acquire: vi.fn(async () => transaction),
  }
  return { transaction, provider }
}

describe('motor transaccional del corpus', () => {
  it('simula commit y libera la transacción', async () => {
    const { transaction, provider } = fixtureProvider()
    const engine = new ImportEngine({
      transactionProvider: provider,
      repository: fixtureRepository(),
      persistentIdentityPolicy: 'disabled',
      executionMode: 'simulated',
    })

    const result = await engine.execute([{
      collection: 'partidos',
      externalId: 'partido:test',
      action: 'INSERT',
      table: 'elecciones',
      reason: 'nuevo',
      data: { name: 'Elección sintética' },
    }])

    expect(result.status).toBe('committed')
    expect(transaction.begin).toHaveBeenCalledOnce()
    expect(transaction.commit).toHaveBeenCalledOnce()
    expect(transaction.rollback).not.toHaveBeenCalled()
    expect(transaction.release).toHaveBeenCalledOnce()
  })

  it('rechaza operaciones ERROR sin iniciar escritura', async () => {
    const { transaction, provider } = fixtureProvider()
    const engine = new ImportEngine({
      transactionProvider: provider,
      repository: fixtureRepository(),
      persistentIdentityPolicy: 'enabled',
      executionMode: 'simulated',
    } as never)

    await expect(engine.execute([{
      collection: 'partidos',
      externalId: 'partido:test',
      action: 'ERROR',
      table: 'elecciones',
      reason: 'referencia inválida',
      data: {},
    }])).rejects.toThrow('Operación bloqueada')

    expect(transaction.begin).toHaveBeenCalledOnce()
    expect(transaction.commit).not.toHaveBeenCalled()
    expect(transaction.rollback).toHaveBeenCalledOnce()
    expect(transaction.release).toHaveBeenCalledOnce()
  })

  it('incluye rollback y release ante referencias inválidas', async () => {
    const { transaction, provider } = fixtureProvider()
    const engine = new ImportEngine({
      transactionProvider: provider,
      repository: fixtureRepository(),
      persistentIdentityPolicy: 'enabled',
      executionMode: 'simulated',
    } as never)

    await expect(engine.execute([{
      collection: 'postulaciones',
      externalId: 'postulacion:test',
      action: 'INSERT',
      table: 'candidaturas',
      reason: 'nuevo',
      data: { foreignId: 'partido:missing' },
    }])).rejects.toThrow('Referencia inexistente')

    expect(transaction.begin).toHaveBeenCalledOnce()
    expect(transaction.commit).not.toHaveBeenCalled()
    expect(transaction.rollback).toHaveBeenCalledOnce()
    expect(transaction.release).toHaveBeenCalledOnce()
  })


  it('revierte y libera si falla el repositorio a mitad de operación', async () => {
    const { transaction, provider } = fixtureProvider()
    const failure = new Error('fallo simulado del repositorio')
    const repository = fixtureRepository({
      insert: vi.fn(async () => { throw failure }),
    })
    const engine = new ImportEngine({
      transactionProvider: provider,
      repository,
      persistentIdentityPolicy: 'disabled',
      executionMode: 'simulated',
    })

    await expect(engine.execute([{
      collection: 'partidos',
      externalId: 'partido:test',
      action: 'INSERT',
      table: 'elecciones',
      reason: 'nuevo',
      data: { name: 'Elección sintética' },
    }])).rejects.toBe(failure)

    expect(transaction.begin).toHaveBeenCalledOnce()
    expect(transaction.commit).not.toHaveBeenCalled()
    expect(transaction.rollback).toHaveBeenCalledOnce()
    expect(transaction.release).toHaveBeenCalledOnce()
  })
})
