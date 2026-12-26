import { COUNTED, PAGE, readAll } from '../read-all'
import { createServiceClient } from '../server'
import { factError } from './facts-shared'

/** Every guide by the name the panel shows: the confirmed one, otherwise the one of the profile. By name. */
export async function listGuideNames(): Promise<{ id: string; name: string }[]> {
  const db = createServiceClient()
  const [guides, confirmed] = await Promise.all([
    readAll(after => db.from('guides').select('id, full_name', COUNTED).gt('id', after).order('id').limit(PAGE), factError),
    readAll(after => db.from('guide_field_values').select('id, guide_id, value', COUNTED)
      .eq('field_key', 'name').eq('state', 'confirmed').gt('id', after).order('id').limit(PAGE), factError),
  ])
  const names = new Map(confirmed.map(row => [row.guide_id, String(row.value)]))
  return guides.map(g => ({ id: g.id, name: names.get(g.id) ?? g.full_name })).sort((a, b) => a.name.localeCompare(b.name))
}
