/** Rows asked for in one read; the API never gives more than its `max_rows` (1000). */
export const PAGE = 1000

type ReadError = { code: string; message: string }
type Page<T> = PromiseLike<{ data: T[] | null; error: ReadError | null }>

/**
 * Every row, page after page by id. One read stops at the API's `max_rows` without saying so, so it
 * goes on until a page comes back empty, whatever that limit is. A failed page throws.
 */
export async function readAll<T extends { id: string }>(
  page: (after: string) => Page<T>,
  toError: (error: ReadError) => Error = ({ code, message }) => new Error(`${code}: ${message}`),
): Promise<T[]> {
  const rows: T[] = []
  for (let after = '00000000-0000-0000-0000-000000000000'; ;) {
    const { data, error } = await page(after)
    if (error != null) throw toError(error)
    if (data == null || data.length === 0) return rows
    rows.push(...data)
    after = data[data.length - 1].id
  }
}
