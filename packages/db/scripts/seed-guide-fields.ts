/**
 * One-off: proposes guide field values from the old `guides` columns (FA-A.10). Prints counts only.
 *
 *   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
 *     npx tsx packages/db/scripts/seed-guide-fields.ts [--allow-remote]
 *
 * Refuses any URL that is not this machine's unless --allow-remote is given, before the data layer is
 * even loaded. Only tj runs it against production (STOP gate in docs/tasks/FA-A.10.md).
 */
import { seedRefusal } from '../src/guides/seed-guard'

async function main(): Promise<void> {
  const refusal = seedRefusal(process.env, process.argv.slice(2))
  if (refusal != null) throw new Error(refusal)
  const { seedGuideFieldsFromOldColumns } = await import('../src/guides/seed-from-old-columns')
  console.log(JSON.stringify(await seedGuideFieldsFromOldColumns(), null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
