/**
 * The water map's marker look (tj 2026-12-08):
 *   'fa'     the FA pin of the /trips and offer maps (map/pin-icon.ts), small — the default since
 *            design pass 3
 *   'color'  the orange dot of FA-7.05, kept for the comparison
 * DEFAULT_PIN is what every page gets. `?pins=color` / `?pins=fa` in the page's address overrides it
 * for that view, so the two can be compared in the browser; any other value is ignored.
 */
export type PinStyle = 'fa' | 'color'

const DEFAULT_PIN: PinStyle = 'fa'

export function pinStyleFrom(search: string): PinStyle {
  const asked = new URLSearchParams(search).get('pins')
  return asked === 'fa' || asked === 'color' ? asked : DEFAULT_PIN
}
