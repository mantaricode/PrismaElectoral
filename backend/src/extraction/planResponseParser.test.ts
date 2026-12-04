import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { parsePlanProposalsResponse } from './planResponseParser.js'
import { JsonResponseTruncatedError } from './truncationError.js'

const responseSchema = z.object({
  propuestas: z.array(z.object({ titulo: z.string() })),
}).strict()

const proposal = { titulo: 'Propuesta' }
const proposalArray = [proposal]

describe('parser tolerante de respuestas del plan', () => {
  it('valida un objeto con clave propuestas', () => {
    expect(responseSchema.parse(parsePlanProposalsResponse(JSON.stringify({ propuestas: proposalArray }))))
      .toEqual({ propuestas: proposalArray })
  })

  it('normaliza un arreglo en el nivel superior', () => {
    expect(responseSchema.parse(parsePlanProposalsResponse(JSON.stringify(proposalArray))))
      .toEqual({ propuestas: proposalArray })
  })

  it.each(['proposals', 'items'])('normaliza la clave alternativa %s', (key) => {
    expect(responseSchema.parse(parsePlanProposalsResponse(JSON.stringify({ [key]: proposalArray }))))
      .toEqual({ propuestas: proposalArray })
  })

  it('acepta un bloque de código ```json', () => {
    const response = `\`\`\`json\n${JSON.stringify({ propuestas: proposalArray })}\n\`\`\``
    expect(responseSchema.parse(parsePlanProposalsResponse(response))).toEqual({ propuestas: proposalArray })
  })

  it('extrae JSON con texto antes y después', () => {
    const response = `Respuesta:\n${JSON.stringify({ propuestas: proposalArray })}\nFin de la respuesta.`
    expect(responseSchema.parse(parsePlanProposalsResponse(response))).toEqual({ propuestas: proposalArray })
  })

  it('reporta JSON truncado para que el request solicite una corrección', () => {
    try {
      parsePlanProposalsResponse('{"propuestas":[{"titulo":"Propuesta"}')
      throw new Error('Se esperaba un error de truncamiento.')
    } catch (error) {
      expect(error).toBeInstanceOf(JsonResponseTruncatedError)
      expect(error).toHaveProperty('message', expect.stringContaining('El contenido JSON está truncado'))
    }
  })
})
