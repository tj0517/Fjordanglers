/**
 * The water map's marker look (tj 2026-12-08: show both, the dot stays the default):
 *   'dot'  the orange dot with the water's name (FA-7.05)
 *   'fa'   the FA pin of the /trips and offer maps (map/pin-icon.ts) with the name
 * DEFAULT_PIN is what every page gets. `?pins=fa` / `?pins=dot` in the page's address overrides it
 * for that view (design pass 2), so the two can be compared in the browser; any other value is ignored.
 */
export type PinStyle = 'dot' | 'fa'

const DEFAULT_PIN: PinStyle = 'dot'

export function pinStyleFrom(search: string): PinStyle {
  const asked = new URLSearchParams(search).get('pins')
  return asked === 'fa' || asked === 'dot' ? asked : DEFAULT_PIN
}
