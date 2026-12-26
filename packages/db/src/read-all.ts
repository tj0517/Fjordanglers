/** Rows asked for in one read; the API never gives more than its `max_rows` (1000). */
export const PAGE = 1000

/** Goes to every `select` of a list: the answer then says how many rows there are, this page and all after it. */
export const COUNTED = { count: 'exact' } as const

type ReadError = { code: string; message: string }
type Page<T> = PromiseLike<{ data: T[] | null; error: ReadError | null; count: number | null }>

/**
 * Every row, page after page by id. One read stops at the API's `max_rows` without saying so, whatever
 * that limit is; the count (COUNTED) tells a page that is the last one from a page that was cut. Without a
 * count it goes on until a page comes back empty. A failed page throws.
 */
export async function readAll<T extends { id: string }>(
  page: (after: string) => Page<T>,
  toError: (error: ReadError) => Error = ({ code, message }) => new Error(`${code}: ${message}`),
): Promise<T[]> {
  const rows: T[] = []
  for (let after = '00000000-0000-0000-0000-000000000000'; ;) {
    const { data, error, count } = await page(after)
    if (error != null) throw toError(error)
    if (data == null || data.length === 0) return rows
    rows.push(...data)
    if (count != null && data.length >= count) return rows
    after = data[data.length - 1].id
  }
}
