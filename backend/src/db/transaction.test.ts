import { afterEach, describe, expect, it, vi } from 'vitest'

const connection = vi.hoisted(() => ({
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
  query: vi.fn(),
}))
const database = vi.hoisted(() => ({ getConnection: vi.fn() }))

vi.mock('./pool.js', () => ({ pool: database }))

import { withTransaction } from './transaction.js'
import { withRollbackTransaction } from './transaction.js'

describe('withTransaction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('commits and releases the same connection after success', async () => {
    database.getConnection.mockResolvedValue(connection)
    connection.beginTransaction.mockResolvedValue(undefined)
    connection.commit.mockResolvedValue(undefined)

    await expect(withTransaction(async () => 'ok')).resolves.toBe('ok')
    expect(connection.beginTransaction).toHaveBeenCalledOnce()
    expect(connection.commit).toHaveBeenCalledOnce()
    expect(connection.rollback).not.toHaveBeenCalled()
    expect(connection.release).toHaveBeenCalledOnce()
  })

  it('rolls back and releases the same connection after failure', async () => {
    const failure = new Error('forced unit-test failure')
    database.getConnection.mockResolvedValue(connection)
    connection.beginTransaction.mockResolvedValue(undefined)
    connection.rollback.mockResolvedValue(undefined)

    await expect(withTransaction(async () => { throw failure })).rejects.toBe(failure)
    expect(connection.rollback).toHaveBeenCalledOnce()
    expect(connection.commit).not.toHaveBeenCalled()
    expect(connection.release).toHaveBeenCalledOnce()
  })

  it('uses a savepoint on the scenario connection and never commits it', async () => {
    database.getConnection.mockResolvedValue(connection)
    connection.beginTransaction.mockResolvedValue(undefined)
    connection.query.mockResolvedValue([{}, []])
    connection.rollback.mockResolvedValue(undefined)

    await withRollbackTransaction(async () => withTransaction(async () => 'ok'))

    expect(connection.beginTransaction).toHaveBeenCalledOnce()
    expect(connection.query).toHaveBeenCalledWith(expect.stringMatching(/^SAVEPOINT rollback_test_\d+$/))
    expect(connection.query).toHaveBeenCalledWith(expect.stringMatching(/^RELEASE SAVEPOINT rollback_test_\d+$/))
    expect(connection.commit).not.toHaveBeenCalled()
    expect(connection.rollback).toHaveBeenCalledOnce()
    expect(connection.release).toHaveBeenCalledOnce()
  })

  it('rolls a failed request back to its savepoint before rolling back the scenario', async () => {
    const failure = new Error('forced nested failure')
    database.getConnection.mockResolvedValue(connection)
    connection.beginTransaction.mockResolvedValue(undefined)
    connection.query.mockResolvedValue([{}, []])
    connection.rollback.mockResolvedValue(undefined)

    await expect(withRollbackTransaction(async () =>
      withTransaction(async () => { throw failure }),
    )).rejects.toBe(failure)

    expect(connection.query).toHaveBeenCalledWith(expect.stringMatching(/^ROLLBACK TO SAVEPOINT rollback_test_\d+$/))
    expect(connection.commit).not.toHaveBeenCalled()
    expect(connection.rollback).toHaveBeenCalledOnce()
    expect(connection.release).toHaveBeenCalledOnce()
  })
})
