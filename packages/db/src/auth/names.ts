import { createServiceClient } from '../server'

/**
 * Names of people of the team by account id: the full name from the profile, or the e-mail of an account
 * without one. A deleted account is left out.
 */
export async function namesOf(
  ids: string[],
  toError: (error: { code: string; message: string }) => Error = ({ message }) => new Error(`names: ${message}`),
): Promise<Record<string, string>> {
  if (ids.length === 0) return {}
  const db = createServiceClient()
  const { data, error } = await db.from('profiles').select('id, full_name').in('id', ids)
  if (error != null) throw toError(error)
  const names = await Promise.all(data.map(async ({ id, full_name }): Promise<[string, string]> => {
    if (full_name != null && full_name.trim() !== '') return [id, full_name]
    const { data: account } = await db.auth.admin.getUserById(id)
    return [id, account.user?.email ?? '']
  }))
  return Object.fromEntries(names.filter(([, name]) => name !== ''))
}
