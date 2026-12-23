/**
 * Throw-away guides with proposals for tests of the Guides screen (FA-A.11), inside and outside this
 * package. Local stack only: the test setup aborts the run on any other database.
 */
import { spawnSync } from 'node:child_process'
import { proposeGuideField, readGuideFields } from '../guides/fields'
import { confirmPriceEntry, proposePriceEntry, readPriceList, type PriceEntryContent } from '../guides/price-list'
import { createServiceClient } from '../server'
import type { GuideFieldKey } from '../shared/guides/fields'

export function localPsql(sql: string): { ok: boolean; out: string; err: string } {
  const url = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54422/postgres'
  const r = spawnSync('psql', [url, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', sql], { encoding: 'utf8' })
  if (r.error != null) throw new Error(`psql could not be started (${r.error.message})`)
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr }
}

/** A GeoJSON MultiPolygon of squares, each given by its south-west corner [longitude, latitude]. */
export function squares(...corners: [number, number][]) {
  const beside = (degrees: number) => Number((degrees + 0.2).toFixed(6))
  return {
    type: 'MultiPolygon' as const,
    coordinates: corners.map(([x, y]): [number, number][][] =>
      [[[x, y], [beside(x), y], [beside(x), beside(y)], [x, beside(y)], [x, y]]]),
  }
}

/** What the statement prints; throws when it is refused. */
export function sql(query: string): string {
  const r = localPsql(query)
  if (!r.ok) throw new Error(r.err)
  return r.out
}

export async function createTestGuide(name: string) {
  const { data, error } = await createServiceClient().from('guides')
    .insert({ full_name: name, country: 'Norway', languages: [], fish_expertise: [] }).select('id').single()
  if (error != null) throw new Error(`createTestGuide: ${error.message}`)
  const guideId = data.id
  let messages = 0
  const source = (quote: string) => ({ kind: 'conversation' as const, ref: `test:${guideId}:${++messages}`, quote })
  const created = (id: string | null) => { if (id == null) throw new Error('expected a new proposal'); return id }

  return {
    id: guideId,
    name,
    propose: async (key: GuideFieldKey, value: unknown, quote = 'as they wrote it') =>
      created(await proposeGuideField({ guideId, key, value, source: source(quote), actorId: null })),
    proposePrice: async (entry: PriceEntryContent, quote = 'as they wrote it') =>
      created(await proposePriceEntry({ guideId, entry, source: source(quote), actorId: null })),
    confirmPrice: (entryId: string, actorId: string) => confirmPriceEntry({ guideId, entryId, actorId }),
    /** A current area with this name; returns its id. */
    area: async (areaName: string, actorId: string, shape = squares([175.8, -38.9])) => {
      const { data: id, error: refused } = await createServiceClient()
        .rpc('guide_area_create', { p_guide_id: guideId, p_name: areaName, p_shape: shape, p_actor: actorId })
      if (refused != null) throw new Error(`area: ${refused.message}`)
      return id
    },
    fields: () => readGuideFields(guideId),
    prices: () => readPriceList(guideId),
    remove: async () => void sql(`
      delete from public.audit_log where table_name in ('guide_field_values', 'guide_price_entries', 'guide_areas') and new_data->>'guide_id' = '${guideId}';
      delete from public.guides where id = '${guideId}';
      delete from public.audit_log where table_name = 'guides' and record_id = '${guideId}'`),
  }
}

export type TestGuide = Awaited<ReturnType<typeof createTestGuide>>

export async function auditOf(recordId: string) {
  const { data, error } = await createServiceClient().from('audit_log')
    .select('operation, old_data, new_data, changed_by').eq('record_id', recordId).order('changed_at')
  if (error != null) throw new Error(error.message)
  return data
}

/** Until the returned function runs, every save about this guide fails in the database. */
export function breakSavesOf(guideId: string): () => void {
  const name = `fa_a11_fails_${guideId.replaceAll('-', '')}`
  // Not DROP TRIGGER: on Supabase it locks every auth table and deadlocks with a test creating an account.
  const drop = `drop function if exists public.${name}() cascade`
  sql(`${drop};
    create function public.${name}() returns trigger language plpgsql as $$ begin raise exception 'audit_log is down (test)'; end $$;
    create trigger ${name} before insert on public.audit_log for each row
      when (new.new_data->>'guide_id' = '${guideId}') execute function public.${name}()`)
  return () => void sql(drop)
}
