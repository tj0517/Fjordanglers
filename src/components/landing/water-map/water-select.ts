/**
 * The map and the water slider pick a water together (design pass, tj 2026-12-08): a click on a water
 * on the map scrolls the slider to its card, a click on a card lights the water up on the map. The two
 * live in different islands (the map is loaded late, the slider is there from the first paint), so
 * they talk through one DOM event instead of a shared React tree.
 */

export const WATER_SELECT_EVENT = 'fa:water-select'

export type WaterSelectDetail = {
  id: string
  /** Who picked it: the slider does not scroll for its own click, the map does not move for its own. */
  from: 'map' | 'card'
}

export function selectWater(detail: WaterSelectDetail): void {
  window.dispatchEvent(new CustomEvent<WaterSelectDetail>(WATER_SELECT_EVENT, { detail }))
}

/** Subscribes to picks; returns the unsubscribe. */
export function onWaterSelect(listener: (detail: WaterSelectDetail) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<WaterSelectDetail>).detail)
  window.addEventListener(WATER_SELECT_EVENT, handler)
  return () => window.removeEventListener(WATER_SELECT_EVENT, handler)
}
