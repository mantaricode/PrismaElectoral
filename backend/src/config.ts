import 'dotenv/config'
import { z } from 'zod'

const optionalNonEmpty = z.string().trim().min(1).optional()
const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  ADMIN_SESSION_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(1_800),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  DB_HOST: optionalNonEmpty.default('localhost'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: optionalNonEmpty.default('root'),
  DB_PASSWORD: z.string().optional().default(''),
  DB_NAME: optionalNonEmpty.default('prisma_electoral_bd'),
  ADMIN_API_TOKEN: z.preprocess(
    (value) => value === '' ? undefined : value,
    z.string().min(32).optional(),
  ),
  AI_API_KEY: optionalNonEmpty,
  AI_BASE_URL: z.string().url().default('https://generativelanguage.googleapis.com/v1beta/openai/'),
  AI_MODEL: z.string().trim().default('gemini-3.6-flash'),
  AI_REQUEST_TIMEOUT: z.coerce.number().int().positive().default(30000),
}).superRefine((environment, context) => {
  const frontendUrl = new URL(environment.FRONTEND_URL)
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(frontendUrl.hostname)
  if ((environment.NODE_ENV === 'production' || !isLoopback) && frontendUrl.protocol !== 'https:') {
    context.addIssue({
      code: 'custom',
      path: ['FRONTEND_URL'],
      message: 'FRONTEND_URL debe usar HTTPS fuera del entorno local.',
    })
  }
})

export const config = environmentSchema.parse(process.env)
export const databaseConfigured = Boolean(config.DB_HOST && config.DB_USER && config.DB_NAME)
