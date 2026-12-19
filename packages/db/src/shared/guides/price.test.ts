import { describe, expect, it } from 'vitest'
import { splitGuidePrice } from './price'

describe('splitGuidePrice — P − 10% to the guide, P + 20% from the client (FA-A.10)', () => {
  it.each([
    ['Seba 670 USD', 67_000, 60_300, 80_400, 20_100],
    ['Josh 1 100 NZD', 110_000, 99_000, 132_000, 33_000],
    // 10% = 3 333.3, 20% = 6 666.6
    ['333.33, neither share a whole cent', 33_333, 30_000, 40_000, 10_000],
    // 10% = 0.5 → 1, 20% = 1 exactly
    ['half a cent rounds up', 5, 4, 6, 2],
    ['one cent', 1, 1, 1, 0],
  ])('%s', (_name, price, guideCents, clientCents, depositCents) => {
    expect(splitGuidePrice(price)).toEqual({ guideCents, clientCents, depositCents })
  })

  it('guide + deposit = client, to the cent, for every price up to 2 000.00 and some large ones', () => {
    const wrong: number[] = []
    const check = (p: number) => {
      const s = splitGuidePrice(p)
      if (s.guideCents + s.depositCents !== s.clientCents || !Object.values(s).every(Number.isSafeInteger)) wrong.push(p)
      if (Math.abs(s.guideCents - p * 0.9) > 0.5001 || Math.abs(s.clientCents - p * 1.2) > 0.5001) wrong.push(p)
    }
    for (let p = 1; p <= 200_000; p++) check(p)
    for (const p of [15_000_001, 999_999_999]) check(p)
    expect(wrong).toEqual([])
  })

  it.each([0, -100, 10.5, Number.NaN, Number.MAX_SAFE_INTEGER])('refuses %s', price => {
    expect(() => splitGuidePrice(price)).toThrow(RangeError)
  })
})
