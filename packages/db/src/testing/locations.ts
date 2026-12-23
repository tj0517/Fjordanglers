/**
 * Throw-away locations for tests (FA-A.17). Local stack only. A visible country can stand once in the
 * database and test files run side by side, so each takes a country that is free right now.
 */
import { COUNTRIES } from '../shared/countries'
import { createServiceClient } from '../server'
import { sql } from './guide-facts'

/** The team member of the seed; written down as the person behind each change. */
export const TEST_STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'

export async function createLocationFixtures() {
  const countries: { id: string; name: string }[] = []

  async function country(): Promise<{ id: string; name: string }> {
    for (let turn = 0; turn < 100; turn++) {
      for (const name of COUNTRIES) {
        const id = sql(`insert into public.locations (kind, name) values ('country', '${name}') on conflict do nothing returning id`)
        if (id !== '') {
          countries.push({ id, name })
          return { id, name }
        }
      }
      await new Promise(done => setTimeout(done, 100))
    }
    throw new Error('no free country for this test')
  }

  return {
    country: await country(),
    /** A second one, for what must not cross a border. */
    anotherCountry: country,
    async place(name: string, countryId?: string): Promise<string> {
      const { data, error } = await createServiceClient().rpc('location_create', {
        p_name: name, p_actor: TEST_STAFF, p_parent_id: countryId ?? countries[0].id,
      })
      if (error != null) throw new Error(error.message)
      return data
    },
    /** People written down for a row, oldest first. */
    auditOf(recordId: string): string[] {
      return sql(`select operation || ' ' || coalesce(changed_by::text, '-') from public.audit_log where record_id = '${recordId}' order by changed_at, id`)
        .split('\n').filter(Boolean)
    },
    remove: () => removeLocations(countries.map(c => c.id)),
  }
}

/** Countries with everything under them, and what was written down about it. */
export function removeLocations(countryIds: string[]): void {
  if (countryIds.length === 0) return
  const ids = countryIds.map(id => `'${id}'`).join(',')
  const mine = `(select id from public.locations where id in (${ids}) or parent_id in (${ids}))`
  sql(`
    delete from public.audit_log where record_id in ${mine}
      or record_id in (select id from public.location_field_values where location_id in ${mine})
      or record_id in (select id from public.location_fact_runs where location_id in ${mine});
    delete from public.location_fact_runs where location_id in ${mine};
    delete from public.location_field_values where location_id in ${mine};
    delete from public.location_guides where location_id in ${mine};
    delete from public.locations where parent_id in (${ids});
    delete from public.locations where id in (${ids})`)
}
