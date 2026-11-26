import type { Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { AppError } from '../errors.js'
import type { CrudResourceDefinition } from '../repositories/CrudResourceRegistry.js'
import { CrudService } from '../services/CrudService.js'

type CrudData = Record<string, string | number | boolean | null | undefined>
const idSchema = z.number().int().min(1).max(4_294_967_295)
const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).max(4_294_967_295).default(0),
}).strict()

function getKey(resource: CrudResourceDefinition, request: Request) {
  const key: Record<string, number> = {}
  for (const { column, param } of resource.keys) {
    key[column] = idSchema.parse(Number(request.params[param]))
  }
  return key
}

function parseRecord(parsed: unknown): CrudData {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new AppError(400, 'INVALID_BODY', 'El cuerpo de la solicitud debe ser un objeto JSON.')
  }
  const data: CrudData = {}
  for (const [key, value] of Object.entries(parsed)) {
    if (value === undefined || value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      data[key] = value
    } else {
      throw new AppError(400, 'INVALID_BODY', 'El cuerpo de la solicitud contiene valores no permitidos.')
    }
  }
  return data
}

function parseBody(schema: z.ZodType, request: Request) {
  return parseRecord(schema.parse(request.body))
}

function parseRecords(value: unknown): CrudData[] {
  if (!Array.isArray(value)) throw new AppError(400, 'INVALID_BODY', 'Los registros relacionados deben enviarse como una lista.')
  return value.map(parseRecord)
}

export function createCrudHandlers(resource: CrudResourceDefinition, service = new CrudService()) {
  return {
    list: async (request: Request, response: Response, next: NextFunction) => {
      try {
        const { limit, offset } = listQuerySchema.parse(request.query)
        response.json(await service.list(resource, limit, offset))
      } catch (error) { next(error) }
    },
    get: async (request: Request, response: Response, next: NextFunction) => {
      try {
        response.json({ data: await service.find(resource, getKey(resource, request)) })
      } catch (error) { next(error) }
    },
    create: async (request: Request, response: Response, next: NextFunction) => {
      try {
        const data = parseBody(resource.createSchema, request)
        response.status(201).json({ data: await service.create(resource, data) })
      } catch (error) { next(error) }
    },
    update: async (request: Request, response: Response, next: NextFunction) => {
      try {
        const data = parseBody(resource.updateSchema, request)
        response.json({ data: await service.update(resource, getKey(resource, request), data) })
      } catch (error) { next(error) }
    },
    remove: async (request: Request, response: Response, next: NextFunction) => {
      try {
        await service.remove(resource, getKey(resource, request))
        response.status(204).end()
      } catch (error) { next(error) }
    },
  }
}

export function createAggregateHandler(
  parentResource: CrudResourceDefinition,
  childResource: CrudResourceDefinition,
  parentColumn: string,
  schema: z.ZodType,
  parentProperty: string,
  childrenProperty: string,
  service = new CrudService(),
) {
  return async (request: Request, response: Response, next: NextFunction) => {
    try {
      const parsed = schema.parse(request.body)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new AppError(400, 'INVALID_BODY', 'El cuerpo de la solicitud debe ser un objeto JSON.')
      }
      const record = parsed as Record<string, unknown>
      const parent = parseRecord(record[parentProperty])
      const children = parseRecords(record[childrenProperty])
      response.status(201).json({
        data: await service.createAggregate(parentResource, parent, childResource, children, parentColumn),
      })
    } catch (error) { next(error) }
  }
}
