import { AppError } from '../errors.js'
import { withTransaction } from '../db/transaction.js'
import { CrudRepository } from '../repositories/CrudRepository.js'
import type { CrudResourceDefinition } from '../repositories/CrudResourceRegistry.js'

type Key = Record<string, number>
type Data = Record<string, string | number | boolean | null | undefined>

const conflictTargetColumns = ['propuesta_id', 'antecedente_id', 'candidato_id', 'partido_id', 'plan_id']

function validateConflictTarget(data: Data) {
  const targets = conflictTargetColumns.filter((column) => data[column] !== undefined && data[column] !== null)
  if (targets.length !== 1) {
    throw new AppError(400, 'INVALID_CONFLICT_TARGET', 'El conflicto debe referenciar exactamente una entidad afectada.')
  }
}

export class CrudService {
  constructor(private readonly repository = new CrudRepository()) {}

  list(resource: CrudResourceDefinition, limit: number, offset: number) {
    return this.repository.list(resource, limit, offset)
  }

  async find(resource: CrudResourceDefinition, key: Key) {
    const row = await this.repository.find(resource, key)
    if (!row) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'No se encontró el recurso solicitado.')
    return row
  }

  create(resource: CrudResourceDefinition, data: Data) {
    return withTransaction(async (connection) => {
      if (resource.table === 'conflictos_documentales') validateConflictTarget(data)
      await this.repository.assertRelations(connection, resource, data)
      const row = await this.repository.insert(connection, resource, data)
      if (!row) throw new AppError(500, 'CREATE_FAILED', 'No se pudo recuperar el registro creado.')
      return row
    })
  }

  createAggregate(
    parentResource: CrudResourceDefinition,
    parentData: Data,
    childResource: CrudResourceDefinition,
    children: Data[],
    parentColumn: string,
  ) {
    return withTransaction(async (connection) => {
      if (parentResource.table === 'conflictos_documentales') validateConflictTarget(parentData)
      await this.repository.assertRelations(connection, parentResource, parentData)
      const parent = await this.repository.insert(connection, parentResource, parentData)
      if (!parent) throw new AppError(500, 'CREATE_FAILED', 'No se pudo recuperar el registro creado.')

      const parentId = Number(parent.id)
      const createdChildren = []
      for (const child of children) {
        const childData = { ...child, [parentColumn]: parentId }
        await this.repository.assertRelations(connection, childResource, childData)
        const createdChild = await this.repository.insert(connection, childResource, childData)
        if (!createdChild) throw new AppError(500, 'CREATE_FAILED', 'No se pudo recuperar un registro relacionado.')
        createdChildren.push(createdChild)
      }

      return { parent, children: createdChildren }
    })
  }

  update(resource: CrudResourceDefinition, key: Key, data: Data) {
    if (!Object.keys(data).length) {
      throw new AppError(400, 'EMPTY_UPDATE', 'Debe enviar al menos un campo para actualizar.')
    }
    return withTransaction(async (connection) => {
      const current = await this.repository.findByKey(connection, resource, key, true)
      if (!current) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'No se encontró el recurso solicitado.')

      const merged = { ...current, ...data } as Data
      if (resource.table === 'conflictos_documentales') validateConflictTarget(merged)
      if (resource.table === 'temas' && data.tema_padre_id === Number(current.id)) {
        throw new AppError(400, 'INVALID_TOPIC_PARENT', 'Un tema no puede ser su propio tema padre.')
      }
      await this.repository.assertRelations(connection, resource, data)
      const updated = await this.repository.update(connection, resource, key, data)
      if (!updated) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'No se encontró el recurso solicitado.')
      return updated
    })
  }

  remove(resource: CrudResourceDefinition, key: Key) {
    return withTransaction(async (connection) => {
      const current = await this.repository.findByKey(connection, resource, key, true)
      if (!current) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'No se encontró el recurso solicitado.')
      if (resource.softDeleteColumn) {
        await this.repository.softDelete(connection, resource, key)
      } else {
        await this.repository.delete(connection, resource, key)
      }
    })
  }
}
