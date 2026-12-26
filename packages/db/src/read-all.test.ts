import { describe, expect, it } from 'vitest'
import { COUNTED, PAGE, readAll } from './read-all'
import { createServiceClient } from './server'

const all = (length: number) => Array.from({ length }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}` }))

/** An API that gives at most `limit` rows, whatever was asked for. */
function api(rows: { id: string }[], limit: number, counted = true) {
  const asked: string[] = []
  const page = async (after: string) => {
    asked.push(after)
    const left = rows.filter(row => row.id > after)
    return { data: left.slice(0, Math.min(PAGE, limit)), error: null, count: counted ? left.length : null }
  }
  return { page, asked }
}

describe('readAll', () => {
  it.each([
    ['nothing', 0, 1000, 1], ['less than a page', 3, 1000, 1], ['exactly a page: no empty read at the end', 1000, 1000, 1],
    ['longer than one read', 2300, 1000, 3], ['an API limit below PAGE', 25, 10, 3], ['the same, ending on the limit', 20, 10, 2],
  ])('%s comes back whole', async (_what, length, limit, reads) => {
    const rows = all(length)
    const { page, asked } = api(rows, limit)
    expect(await readAll(page)).toEqual(rows)
    expect(asked).toHaveLength(reads)
  })

  it('RED: without a count a short page is not taken for the last one', async () => {
    const rows = all(25)
    const { page, asked } = api(rows, 10, false)
    expect(await readAll(page)).toEqual(rows)
    expect(asked).toHaveLength(4)
  })

  it('a failed page throws', async () => {
    await expect(readAll(async () => ({ data: null, error: { code: '500', message: 'down' }, count: null }))).rejects.toThrow('500: down')
  })

  it('the real API counts this page and all after it', async () => {
    const db = createServiceClient()
    const first = await db.from('profiles').select('id', COUNTED).gt('id', '00000000-0000-0000-0000-000000000000').order('id').limit(1).throwOnError()
    const next = await db.from('profiles').select('id', COUNTED).gt('id', first.data[0].id).order('id').limit(1).throwOnError()
    expect(first.data).toHaveLength(1)
    expect(next.count).toBe(first.count! - 1)
  })
})
