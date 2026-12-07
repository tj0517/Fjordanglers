/** The id of a water's card (FA-7.05) — the map's markers scroll to it. Shared by the cards and the map. */
export function waterCardId(waterId: string): string {
  return `water-${waterId}`
}
