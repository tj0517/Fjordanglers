/**
 * Month ranges as the hubs and the home page print them (FA-1.65). Pure; moved out of the old hub view
 * (FA-7.14), which no longer exists.
 */
export const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const

/**
 * "April to September" from [4..9]; a season across the new year reads "October to April";
 * gaps give "May to June, September"; all twelve months read "All year". Null when empty.
 */
export function monthRange(months: readonly number[]): string | null {
  const set = new Set(months.filter(m => m >= 1 && m <= 12))
  if (set.size === 0) return null
  if (set.size === 12) return 'All year'

  // Start each run at a month whose predecessor is not in the set — that also handles Dec → Jan.
  const runs: string[] = []
  for (let m = 1; m <= 12; m++) {
    const prev = m === 1 ? 12 : m - 1
    if (!set.has(m) || set.has(prev)) continue
    let end = m
    while (set.has(end === 12 ? 1 : end + 1)) end = end === 12 ? 1 : end + 1
    runs.push(end === m ? MONTH_NAMES[m - 1] : `${MONTH_NAMES[m - 1]} to ${MONTH_NAMES[end - 1]}`)
  }
  return runs.join(', ')
}
