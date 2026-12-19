/**
 * The data layer's validated environment. SERVER-ONLY, like the app's own env module.
 *
 * Throws on first import when a variable is missing or malformed. The build phase skips the check
 * for the same reason as `apps/web/src/lib/env.ts`: the build container may lack server-only secrets.
 */
import type { z } from 'zod'
import { dbEnvSchema } from './env-schema'

type DbEnv = z.infer<typeof dbEnvSchema>

function validateDbEnv(): DbEnv {
  const result = dbEnvSchema.safeParse(process.env)
  if (!result.success) {
    const messages = result.error.issues.map(i => `  ${i.path.join('.')}: ${i.message}`).join('\n')
    throw new Error(`\n❌ Invalid environment variables (@fa/db):\n${messages}\n`)
  }
  return result.data
}

export const env: DbEnv =
  process.env.NEXT_PHASE === 'phase-production-build'
    ? (process.env as unknown as DbEnv)
    : validateDbEnv()
