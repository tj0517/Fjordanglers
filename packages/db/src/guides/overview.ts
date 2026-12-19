/**
 * The Guides screen (FA-A.11): the list, one guide's card, and what a person does on it.
 *
 * SERVER-ONLY and guarded by the caller, like ./fields and ./price-list. Every decision takes the id
 * of the guide whose card is open and refuses a value or an entry of another guide.
 */
import { createServiceClient } from '../server'
import { GUIDE_CARD_KEYS, type GuideFieldKey, type GuideFieldValue } from '../shared/guides/fields'
import { GuideFactError, factError } from './facts-shared'
import { confirmGuideField, correctGuideField, readGuideFields, rejectGuideField, withdrawGuideField, type GuideFieldState } from './fields'
import {
  confirmPriceEntry, correctPriceEntry, readPriceList, rejectPriceEntry, withdrawPriceEntry,
  type ClashAnswer, type PriceEntryContent, type StoredPriceEntry,
} from './price-list'

const PAGE = 1000

type Page<T> = PromiseLike<{ data: T[] | null; error: { code: string; message: string } | null }>

/**
 * Every row, page after page by id. One read stops at the API's `max_rows` (1000) without saying so,
 * so it goes on until a page comes back empty, whatever that limit is.
 */
async function readAll<T extends { id: string }>(page: (after: string) => Page<T>): Promise<T[]> {
  const rows: T[] = []
  for (let after = '00000000-0000-0000-0000-000000000000'; ;) {
    const { data, error } = await page(after)
    if (error != null) throw factError(error)
    if (data == null || data.length === 0) return rows
    rows.push(...data)
    after = data[data.length - 1].id
  }
}

/** The confirmed value, or every proposed one when nobody has confirmed any yet. */
export interface ShownValue {
  confirmed: boolean
  values:    string[]
}

export interface GuideListItem {
  id:        string
  name:      string
  country:   ShownValue | null
  base:      ShownValue | null
  /** The confirmed cooperation status; null until someone confirms one. */
  status:    string | null
  /** Confirmed fields, out of GUIDE_CARD_KEYS. */
  confirmed: number
  /** Proposed field values and proposed price-list entries. */
  waiting:   number
}

const SHOWN_KEYS = ['name', 'country', 'base', 'cooperation_status'] as const satisfies GuideFieldKey[]

/** All guides: most waiting first, then by name. */
export async function listGuides(): Promise<GuideListItem[]> {
  const db = createServiceClient()
  const [guides, facts, shown, entries] = await Promise.all([
    readAll(after => db.from('guides').select('id, full_name').gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('guide_field_values').select('id, guide_id, state')
      .in('state', ['proposed', 'confirmed']).in('field_key', GUIDE_CARD_KEYS).gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('guide_field_values').select('id, guide_id, field_key, state, value, created_at')
      .in('state', ['proposed', 'confirmed']).in('field_key', [...SHOWN_KEYS]).gt('id', after).order('id').limit(PAGE)),
    readAll(after => db.from('guide_price_entries').select('id, guide_id')
      .eq('state', 'proposed').gt('id', after).order('id').limit(PAGE)),
  ])

  const items = new Map(guides.map(g => [g.id, { id: g.id, name: g.full_name, confirmed: 0, waiting: 0 }]))
  for (const { guide_id, state } of facts) {
    const item = items.get(guide_id)
    if (item == null) continue
    if (state === 'confirmed') item.confirmed++
    else item.waiting++
  }
  for (const { guide_id } of entries) {
    const item = items.get(guide_id)
    if (item != null) item.waiting++
  }

  const values = new Map<string, ShownValue>()
  for (const row of shown.sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const at = `${row.guide_id}:${row.field_key}`
    const value = String(row.value)
    const known = values.get(at)
    if (row.state === 'confirmed') values.set(at, { confirmed: true, values: [value] })
    else if (known == null) values.set(at, { confirmed: false, values: [value] })
    else if (!known.confirmed) known.values.push(value)
  }
  const shownOf = (id: string, key: (typeof SHOWN_KEYS)[number]) => values.get(`${id}:${key}`) ?? null
  const confirmedOf = (id: string, key: (typeof SHOWN_KEYS)[number]) => {
    const value = shownOf(id, key)
    return value?.confirmed === true ? value.values[0] : null
  }

  return [...items.values()]
    .map(item => ({
      ...item,
      name:    confirmedOf(item.id, 'name') ?? item.name,
      country: shownOf(item.id, 'country'),
      base:    shownOf(item.id, 'base'),
      status:  confirmedOf(item.id, 'cooperation_status'),
    }))
    .sort((a, b) => b.waiting - a.waiting || a.name.localeCompare(b.name))
}

export interface GuideCard {
  id:     string
  name:   string
  fields: Record<GuideFieldKey, GuideFieldState>
  prices: StoredPriceEntry[]
  /** Names of the people who decided about something here, by id. */
  people: Record<string, string>
}

export async function readGuideCard(guideId: string): Promise<GuideCard | null> {
  const db = createServiceClient()
  const [guide, fields, prices] = await Promise.all([
    db.from('guides').select('id, full_name').eq('id', guideId).maybeSingle(),
    readGuideFields(guideId),
    readPriceList(guideId),
  ])
  if (guide.error != null) throw factError(guide.error)
  if (guide.data == null) return null

  const name = fields.name.confirmed?.value
  const deciders = [...Object.values(fields).map(f => f.confirmed?.decidedBy), ...prices.map(p => p.decidedBy)]
  return {
    id:     guide.data.id,
    name:   typeof name === 'string' ? name : guide.data.full_name,
    fields,
    prices,
    people: await namesOf([...new Set(deciders.filter(id => id != null))]),
  }
}

/** Full name from the profile, or the e-mail of an account without one. A deleted account is left out. */
async function namesOf(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {}
  const db = createServiceClient()
  const { data, error } = await db.from('profiles').select('id, full_name').in('id', ids)
  if (error != null) throw factError(error)
  const names = await Promise.all(data.map(async ({ id, full_name }): Promise<[string, string]> => {
    if (full_name != null && full_name.trim() !== '') return [id, full_name]
    const { data: account } = await db.auth.admin.getUserById(id)
    return [id, account.user?.email ?? '']
  }))
  return Object.fromEntries(names.filter(([, name]) => name !== ''))
}

async function assertOfGuide(table: 'guide_field_values' | 'guide_price_entries', id: string, guideId: string) {
  const { data, error } = await createServiceClient().from(table).select('guide_id').eq('id', id).maybeSingle()
  if (error != null) throw factError(error)
  if (data?.guide_id !== guideId) throw new GuideFactError('not_found', `${table} ${id} is not of guide ${guideId}`)
}

export type FieldDecision =
  | { kind: 'confirm' }
  | { kind: 'correct'; value: GuideFieldValue }
  | { kind: 'reject' }
  | { kind: 'withdraw' }

export async function decideGuideField(input: {
  guideId: string; valueId: string; decision: FieldDecision; actorId: string
}): Promise<void> {
  const { guideId, valueId, decision, actorId } = input
  await assertOfGuide('guide_field_values', valueId, guideId)
  if (decision.kind === 'confirm') await confirmGuideField(valueId, actorId)
  if (decision.kind === 'correct') await correctGuideField(valueId, decision.value, actorId)
  if (decision.kind === 'reject') await rejectGuideField(valueId, actorId)
  if (decision.kind === 'withdraw') await withdrawGuideField(valueId, actorId)
}

export type PriceDecision =
  | { kind: 'confirm'; answer?: ClashAnswer }
  /** The entry keeps its area: the screen has no control for it until FA-A.12. */
  | { kind: 'correct'; entry: Omit<PriceEntryContent, 'areaId'>; answer?: ClashAnswer }
  | { kind: 'reject' }
  | { kind: 'withdraw' }

export async function decidePriceEntry(input: {
  guideId: string; entryId: string; decision: PriceDecision; actorId: string
}): Promise<void> {
  const { guideId, entryId, decision, actorId } = input
  await assertOfGuide('guide_price_entries', entryId, guideId)
  if (decision.kind === 'confirm') await confirmPriceEntry({ guideId, entryId, actorId, answer: decision.answer })
  if (decision.kind === 'correct') {
    const areaId = (await readPriceList(guideId)).find(e => e.id === entryId)?.areaId ?? null
    await correctPriceEntry({ guideId, entryId, actorId, entry: { ...decision.entry, areaId }, answer: decision.answer })
  }
  if (decision.kind === 'reject') await rejectPriceEntry(entryId, actorId)
  if (decision.kind === 'withdraw') await withdrawPriceEntry(entryId, actorId)
}
