/**
 * The maps drawn in "Choose" on the three country hubs (FA-7.25): in one panel with the heading, above the cards.
 * Drawings made for these pages, kept in public/maps and shown as images, never pasted into the HTML.
 * By the page's address, because a map belongs to one page and changes only together with its drawing.
 */
export type HubMap = { src: string; width: number; height: number; alt: string }

export const HUB_MAPS: Readonly<Record<string, HubMap>> = {
  'iceland/trips': {
    src: '/maps/iceland-fly-fishing-map.svg', width: 1500, height: 1200,
    alt: 'Map of Iceland: fly fishing with local guides',
  },
  'new-zealand': {
    src: '/maps/new-zealand-fly-fishing-map.svg', width: 1200, height: 1500,
    alt: 'Map of New Zealand fly fishing regions: North Island and South Island',
  },
  patagonia: {
    src: '/maps/patagonia-fly-fishing-regions-map.svg', width: 1200, height: 1500,
    alt: 'Fly fishing regions in Patagonia: Bariloche, Puerto Natales and Torres del Paine, Punta Arenas, Tierra del Fuego',
  },
}
