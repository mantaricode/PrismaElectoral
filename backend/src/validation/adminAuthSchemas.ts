import { z } from 'zod'

export const adminLoginSchema = z.object({
  credential: z.string().min(1).max(4096),
}).strict()
