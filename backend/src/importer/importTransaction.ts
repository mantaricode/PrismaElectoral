import type { CorpusCollectionName } from '../validation/corpusSchemas.js'

export type ImportAction = 'INSERT' | 'UPDATE' | 'SKIP' | 'ERROR'

export type ImportPlanOperation = {
  collection: CorpusCollectionName
  externalId: string
  action: ImportAction
  table: string
  reason: string
  data: Record<string, unknown>
}

export type ImportIdentitySource =
  | 'external_map'
  | 'natural_key'
  | 'temporary_run_map'
  | 'unknown'

export type ImportIdentity = {
  collection: CorpusCollectionName
  externalId: string
  internalId?: number
  source: ImportIdentitySource
}

export type ImportTransaction = {
  begin(): Promise<void>
  commit(): Promise<void>
  rollback(): Promise<void>
  release(): Promise<void>
}

export type ImportTransactionProvider = {
  acquire(): Promise<ImportTransaction>
}

export type ImportRepository = {
  resolveExternalIdentity(operation: ImportPlanOperation): Promise<ImportIdentity>
  resolveForeignKey(
    collection: CorpusCollectionName,
    externalId: string,
  ): Promise<number | undefined>
  insert(operation: ImportPlanOperation, resolvedForeignKeys: ReadonlyMap<string, number>): Promise<ImportIdentity>
  update(operation: ImportPlanOperation, internalId: number, resolvedForeignKeys: ReadonlyMap<string, number>): Promise<void>
  skip(operation: ImportPlanOperation): Promise<void>
}

export type ImportEngineOptions = {
  transactionProvider: ImportTransactionProvider
  repository: ImportRepository
  persistentIdentityPolicy: 'disabled'
  executionMode: 'simulated'
}

export type ImportEngineResult = {
  status: 'committed' | 'rolled_back'
  identities: ImportIdentity[]
  operations: ImportPlanOperation[]
}

export class ImportEngine {
  constructor(private readonly options: ImportEngineOptions) {}

  async execute(operations: readonly ImportPlanOperation[]): Promise<ImportEngineResult> {
    if (this.options.executionMode !== 'simulated') {
      throw new Error('El motor solo admite ejecución simulada.')
    }

    const transaction = await this.options.transactionProvider.acquire()
    const identities: ImportIdentity[] = []
    let committed = false

    try {
      await transaction.begin()

      for (const operation of operations) {
        if (operation.action === 'ERROR') {
          throw new Error(`Operación bloqueada para ${operation.collection}[externalId=${operation.externalId}]`)
        }

        if (operation.action === 'SKIP') {
          await this.options.repository.skip(operation)
          continue
        }

        const knownIdentity = await this.options.repository.resolveExternalIdentity(operation)
        const foreignKeys = new Map<string, number>()

        for (const [field, value] of Object.entries(operation.data)) {
          if (field === 'externalId' || !field.toLowerCase().endsWith('id') || typeof value !== 'string') continue
          const internalId = await this.options.repository.resolveForeignKey(operation.collection, value)
          if (internalId === undefined) {
            throw new Error(
              `Referencia inexistente ${operation.collection}.${field}=${value} durante ${operation.externalId}.`,
            )
          }
          foreignKeys.set(field, internalId)
        }

        if (operation.action === 'INSERT') {
          if (knownIdentity.internalId !== undefined) {
            throw new Error(
              `Conflicto de identidad para ${operation.collection}[externalId=${operation.externalId}]: el registro ya existe.`,
            )
          }
          const created = await this.options.repository.insert(operation, foreignKeys)
          identities.push(created)
          continue
        }

        if (knownIdentity.internalId === undefined) {
          throw new Error(
            `No se encontró el registro existente para UPDATE ${operation.collection}[externalId=${operation.externalId}].`,
          )
        }
        await this.options.repository.update(operation, knownIdentity.internalId, foreignKeys)
        identities.push(knownIdentity)
      }

      await transaction.commit()
      committed = true
      return { status: 'committed', identities, operations: [...operations] }
    } catch (error) {
      if (!committed) await transaction.rollback()
      throw error
    } finally {
      await transaction.release()
    }
  }
}
