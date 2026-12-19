/**
 * One-off seed of proposals from the old `guides` columns (FA-A.10). Run by
 * packages/db/scripts/seed-guide-fields.ts. Safe to run again: `guide_field_propose` skips a value
 * already proposed, confirmed, superseded or rejected, whatever its source was.
 *
 * Only columns that say the same thing as the new field are read. Left out on purpose, because what
 * they mean for the new fields is tj's to say (docs/tasks/FA-A.10.md): `status` / `is_hidden`,
 * `terms_accepted_at`, `cancellation_policy`, `accepted_payment_methods`,
 * `default_balance_payment_method`, `invite_email`. IBAN data has no field here. Nothing in
 * `guide_private` maps: production has only IBAN columns filled there (read 2026-12-19).
 */
import { createServiceClient } from '../server'
import { checkFieldValue, type GuideFieldKey } from '../shared/guides/fields'
import { proposeGuideField } from './fields'

export interface SeedCounts {
  guides:   number
  proposed: number
  /** Already known to the new tables. */
  skipped:  number
  /** The old column holds something the field cannot (a country outside the list): column → how many. */
  unusable: Record<string, number>
}

/** `guideIds`: only these guides — for tests; the script seeds everyone. */
export async function seedGuideFieldsFromOldColumns(guideIds?: string[]): Promise<SeedCounts> {
  let query = createServiceClient().from('guides').select(
    'id, full_name, country, city, languages, response_time_hours, fish_expertise, boat_name, boat_type, boat_length_m, boat_engine, boat_capacity',
  ).order('id')
  if (guideIds != null) query = query.in('id', guideIds)
  const { data: guides, error } = await query
  if (error != null) throw new Error(`reading guides: ${error.message}`)

  const counts: SeedCounts = { guides: guides.length, proposed: 0, skipped: 0, unusable: {} }
  for (const g of guides) {
    const boat = [
      g.boat_name,
      g.boat_type?.replaceAll('_', ' '),
      g.boat_length_m == null ? null : `${g.boat_length_m} m`,
      g.boat_engine == null ? null : `engine ${g.boat_engine}`,
      g.boat_capacity == null ? null : `capacity ${g.boat_capacity}`,
    ].filter(part => part != null && part.trim() !== '')

    const found: [GuideFieldKey, string, unknown][] = [
      ['name',           'guides.full_name',           g.full_name],
      ['country',        'guides.country',             g.country],
      ['base',           'guides.city',                g.city],
      ['languages',      'guides.languages',           g.languages],
      ['response_speed', 'guides.response_time_hours', g.response_time_hours == null ? null : `${g.response_time_hours} h`],
      ['species',        'guides.fish_expertise',      g.fish_expertise.join(', ')],
      ['wading_or_boat', 'guides.boat_*',              boat.length === 0 ? null : `Boat: ${boat.join(', ')}`],
    ]
    for (const [key, ref, value] of found) {
      if (value == null || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0)) continue
      if (!checkFieldValue(key, value).ok) {
        counts.unusable[ref] = (counts.unusable[ref] ?? 0) + 1
        continue
      }
      const id = await proposeGuideField({ guideId: g.id, key, value, source: { kind: 'old_column', ref }, actorId: null })
      if (id == null) counts.skipped++
      else counts.proposed++
    }
  }
  return counts
}
