/**
 * The EUR → toCurrency rate of a past day (ECB reference rate, 'YYYY-MM-DD'), used to freeze a rate at
 * the moment of a payment or a phase change (CLAUDE.md rule 6), never "today's" rate. Not cached — each
 * date is looked up once and the result is frozen into the row. Returns null on any error. Both apps
 * hand it to the engine (moved out of apps/web/src/lib/fx.ts in FA-A.23).
 */
export async function fetchEurRateOn(date: string, toCurrency: string): Promise<number | null> {
  try {
    const res = await fetch(`https://api.frankfurter.app/${date}?from=EUR&to=${toCurrency}`)
    if (!res.ok) return null
    const data = (await res.json()) as { rates: Record<string, number> }
    return data.rates[toCurrency] ?? null
  } catch {
    return null
  }
}

/**
 * The ECB reference rates published from `from` to `to` ('YYYY-MM-DD', both included), by day. Weekends
 * and holidays have none. Throws when they cannot be read: the caller tries again another day.
 */
export async function fetchEurRatesBetween(from: string, to: string, toCurrency: string): Promise<Map<string, number>> {
  const res = await fetch(`https://api.frankfurter.app/${from}..${to}?from=EUR&to=${toCurrency}`)
  if (!res.ok) throw new Error(`exchange rates: HTTP ${res.status}`)
  const data = (await res.json()) as { rates?: Record<string, Record<string, number>> }
  return new Map(Object.entries(data.rates ?? {}).flatMap(([day, rates]) => (rates[toCurrency] > 0 ? [[day, rates[toCurrency]] as const] : [])))
}
