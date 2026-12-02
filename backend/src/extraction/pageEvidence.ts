import { z } from 'zod'
import { citationAppearsOnPage, type ExtractedPage } from './pdfText.js'

export function pageEvidence<T extends z.ZodTypeAny>(valueSchema: T) {
  const shape = z.object({
    valor: valueSchema.nullable(),
    pagina: z.number().int().min(1).nullable(),
    cita: z.string().min(1).nullable(),
  }).strict()
  return shape.superRefine((item, context) => {
    const hasValue = (item as Record<string, unknown>).valor !== null
    for (const key of ['pagina', 'cita'] as const) {
      if ((item[key] !== null) !== hasValue) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: 'Si el valor no aparece en el PDF, valor, página y cita deben ser null.',
        })
      }
    }
  })
}

export type PageEvidenceValue<T> = {
  valor: T | null
  pagina: number | null
  cita: string | null
}

export function isPageEvidenceSupported<T>(
  value: PageEvidenceValue<T>,
  pages: readonly ExtractedPage[],
) {
  if (value.valor === null) return value.pagina === null && value.cita === null
  if (value.pagina === null || value.cita === null) return false
  const page = pages.find((candidate) => candidate.page === value.pagina)
  if (!page || page.possibleScan) return false
  return citationAppearsOnPage(value.cita, page.text) &&
    citationAppearsOnPage(String(value.valor), page.text)
}
