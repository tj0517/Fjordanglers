/** May the one-off seed (scripts/seed-guide-fields.ts) run? A refusal, or null. Pure: loads no client (FA-A.10). */
export function seedRefusal(env: Record<string, string | undefined>, args: readonly string[]): string | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  if (url === '' || (env.SUPABASE_SERVICE_ROLE_KEY ?? '') === '') {
    return 'REFUSED: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set. Nothing was read or written.'
  }
  if (!isLocal(url) && !args.includes('--allow-remote')) {
    return 'REFUSED: the database URL is not local and --allow-remote was not given. Nothing was read or written.'
  }
  return null
}

function isLocal(url: string): boolean {
  try {
    return ['127.0.0.1', 'localhost'].includes(new URL(url).hostname)
  } catch {
    return false
  }
}
