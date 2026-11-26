import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crudResources } from '../repositories/CrudResourceRegistry.js'

const connection = {}
const repository = vi.hoisted(() => ({
  list: vi.fn(),
  findByKey: vi.fn(),
  assertRelations: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  softDelete: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('../db/transaction.js', () => ({
  withTransaction: vi.fn(async (work: (connection: object) => Promise<unknown>) => work(connection)),
}))

vi.mock('../repositories/CrudRepository.js', () => ({
  CrudRepository: vi.fn(function CrudRepositoryMock() { return repository }),
}))

import { CrudService } from './CrudService.js'

describe('CrudService', () => {
  const service = new CrudService()

  beforeEach(() => {
    for (const mock of Object.values(repository)) mock.mockReset()
    repository.findByKey.mockResolvedValue({ id: 8, propuesta_id: 3, fuente_id: 5 })
    repository.assertRelations.mockResolvedValue(undefined)
    repository.insert.mockResolvedValue({ id: 10 })
    repository.update.mockResolvedValue({ id: 8 })
    repository.delete.mockResolvedValue(undefined)
    repository.softDelete.mockResolvedValue(undefined)
  })

  it('comprueba las referencias dentro de la transacción antes de insertar', async () => {
    const resource = crudResources.candidacies!
    const data = { eleccion_id: 1, candidato_id: 2, partido_id: 3, cargo_postulado: 'Presidencia' }

    await expect(service.create(resource, data)).resolves.toEqual({ id: 10 })
    expect(repository.assertRelations).toHaveBeenCalledWith(connection, resource, data)
    expect(repository.insert).toHaveBeenCalledWith(connection, resource, data)
    expect(repository.assertRelations.mock.invocationCallOrder[0])
      .toBeLessThan(repository.insert.mock.invocationCallOrder[0]!)
  })

  it('inserta padre e hijos relacionados en la misma transacción', async () => {
    repository.insert
      .mockResolvedValueOnce({ id: 10 })
      .mockResolvedValueOnce({ propuesta_id: 10, tema_id: 6 })

    await expect(service.createAggregate(
      crudResources.proposals!,
      { plan_id: 2, codigo: 'P-1', titulo: 'Propuesta', resumen: 'Resumen' },
      crudResources.proposalTopics!,
      [{ tema_id: 6, es_principal: true }],
      'propuesta_id',
    )).resolves.toEqual({
      parent: { id: 10 },
      children: [{ propuesta_id: 10, tema_id: 6 }],
    })

    expect(repository.assertRelations).toHaveBeenNthCalledWith(
      2, connection, crudResources.proposalTopics, { tema_id: 6, es_principal: true, propuesta_id: 10 },
    )
    expect(repository.insert).toHaveBeenNthCalledWith(
      2, connection, crudResources.proposalTopics, { tema_id: 6, es_principal: true, propuesta_id: 10 },
    )
  })

  it('aborta la creación si no existe una entidad relacionada', async () => {
    repository.assertRelations.mockRejectedValueOnce(new Error('missing related row'))

    await expect(service.create(crudResources.proposals!, {
      plan_id: 99, codigo: 'P-1', titulo: 'Propuesta', resumen: 'Resumen',
    })).rejects.toThrow('missing related row')
    expect(repository.insert).not.toHaveBeenCalled()
  })

  it('mantiene exactamente una entidad afectada al actualizar un conflicto', async () => {
    repository.findByKey.mockResolvedValueOnce({
      id: 8, propuesta_id: 3, antecedente_id: null, candidato_id: null, partido_id: null, plan_id: null,
    })

    await expect(service.update(crudResources.conflicts!, { id: 8 }, {
      propuesta_id: null, antecedente_id: 4,
    })).resolves.toEqual({ id: 8 })
    expect(repository.assertRelations).toHaveBeenCalledWith(
      connection,
      crudResources.conflicts,
      { propuesta_id: null, antecedente_id: 4 },
    )
  })

  it('desactiva entidades con columna activo y elimina físicamente las demás', async () => {
    await service.remove(crudResources.people!, { id: 4 })
    await service.remove(crudResources.sources!, { id: 5 })

    expect(repository.softDelete).toHaveBeenCalledWith(connection, crudResources.people, { id: 4 })
    expect(repository.delete).toHaveBeenCalledWith(connection, crudResources.sources, { id: 5 })
  })
})
