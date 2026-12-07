import { createReadStream } from 'node:fs'
import type { Request, Response, NextFunction } from 'express'
import { PlanDocumentService } from '../services/PlanDocumentService.js'
import { entityIdParamsSchema, emptyQuerySchema } from '../validation/databaseSchemas.js'

const service = new PlanDocumentService()

export const getPlanDocument = async (
  request: Request,
  response: Response,
  next: NextFunction,
) => {
  try {
    emptyQuerySchema.parse(request.query)
    const { id } = entityIdParamsSchema.parse({ id: request.params.planId })
    const document = await service.getPdfFile(id)
    response.status(200)
    response.setHeader('Content-Type', 'application/pdf')
    response.setHeader('Content-Disposition', `inline; filename=\"plan.pdf\"; filename*=UTF-8''${encodeURIComponent(document.fileName)}`)
    response.setHeader('Content-Length', String(document.size))
    response.setHeader('Cache-Control', 'private, no-store')
    createReadStream(document.filePath).on('error', next).pipe(response)
  } catch (error) {
    next(error)
  }
}
