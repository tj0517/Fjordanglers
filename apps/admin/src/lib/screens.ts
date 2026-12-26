/**
 * Which screen the panel shows, and what it keeps of the screens opened before (FA-A.43). Plain functions
 * without React or the router; components/screens.tsx draws what they decide.
 *
 * The address decides. A new address shows the copy kept in this browser, or a skeleton, and the server is
 * asked once; its answer takes the place of either. Copies live in the memory of the open page only: a
 * reload and signing out leave none.
 */
import type { ReactNode } from 'react'

/** Where a screen stands: its path, and the key its copy is kept under. */
export interface Place { path: string; key: string }

/** Lists that filter in the browser: one screen, whatever the query says. */
const FILTERED_HERE = new Set(['/inquiries', '/guides'])

export function placeOf(path: string, search: string): Place {
  return { path, key: search === '' || FILTERED_HERE.has(path) ? path : `${path}?${search}` }
}

/** Screens whose content may change under a person who is using them, as it does after each of their saves. */
const LIVE = /^\/(inquiries(\/[^/]+)?|today|care|guides)$/

/** How many screens are kept, and for how long: "opened a moment ago". */
export const KEPT_MAX = 20
export const KEPT_MS = 10 * 60_000
/** After so many answers in a row that do not fit, the screen stays as it is. */
const ASK_MAX = 3
const KNOWN_MAX = 60

interface Kept { node: ReactNode; version: string; at: number }

export interface ScreensState {
  /** Null until the first screen has been drawn. */
  place:   Place | null
  /** The first screen of a page load is drawn where the server drew it; after leaving it, all are drawn by the frame. */
  inPlace: boolean
  /** Null: a skeleton. */
  node:    ReactNode
  /** `kept`: a copy, until the server answers. `before`: what stood on this path under another tab. */
  from:    'server' | 'kept' | 'before'
  /** Grows when the content has to start anew. */
  mount:   number
  /** The server is to be asked for the current address; null when there is nothing to ask. Grows with each question. */
  ask:     number | null
  asked:   number
  tries:   number
  /** The server answered with something that is not a screen ("Not found"): shown where Next drew it. */
  other:   boolean
  /** Where a click or Back leads while the router has not got there yet. */
  ahead:   Place | null
  /** Renders of the server seen so far, so that an old one is not taken for an answer. */
  known:   readonly string[]
  kept:    ReadonlyMap<string, Kept>
}

export const NOTHING_YET: ScreensState = {
  place: null, inPlace: true, node: null, from: 'server', mount: 0, ask: null, asked: 0, tries: 0, other: false, ahead: null, known: [], kept: new Map(),
}

interface Now { version: string; now: number }

/** What the person did on the screen since it was opened. */
export interface Touched { any: boolean; edited: boolean }

export type ScreenEvent =
  /** The address changed. */
  | ({ type: 'visit'; place: Place } & Now)
  /** A screen drawn by the server is here; `version` is the one its request carried. */
  | ({ type: 'arrived'; id: string; place: Place; node: ReactNode; drawnAt: string; touched: Touched } & Now)
  /** The question ended without a screen. `other`: something else stands there instead. */
  | { type: 'answered'; other: boolean }
  | { type: 'again' }
  /** A save that was still on its way when the person left has ended: a copy on display is from before it. */
  | { type: 'outdated' }
  | { type: 'ahead'; place: Place | null }
  /** The server drew nothing: whoever is asking now may not see it. Nothing stays, shown or kept. */
  | { type: 'forget' }

const ask = (state: ScreensState, tries: number): ScreensState => ({ ...state, ask: state.asked + 1, asked: state.asked + 1, tries })

function visit(state: ScreensState, place: Place, { version, now }: Now): ScreensState {
  const samePath = state.place?.path === place.path
  const copy = state.kept.get(place.key)
  const usable = copy != null && copy.version === version && now - copy.at < KEPT_MS
  return {
    ...state, place, ahead: null, other: false, tries: 0,
    inPlace: state.inPlace && (state.place == null || samePath),
    mount:   samePath ? state.mount : state.mount + 1,
    // The head and the tabs stay while another tab of the same screen is on its way.
    ...(usable ? { node: copy.node, from: 'kept' } : samePath ? { from: 'before' } : { node: null, from: 'server' }),
  }
}

function keep(kept: ScreensState['kept'], key: string, copy: Kept): ScreensState['kept'] {
  const next = new Map(kept)
  next.delete(key)
  next.set(key, copy)
  while (next.size > KEPT_MAX) next.delete([...next.keys()][0])
  return next
}

const without = (kept: ScreensState['kept'], key: string | undefined) => new Map([...kept].filter(([name]) => name !== key))

export function screensAfter(state: ScreensState, event: ScreenEvent): ScreensState {
  switch (event.type) {
    case 'visit':
      if (state.place == null) return { ...state, place: event.place }
      return state.place.key === event.place.key ? state : ask(visit(state, event.place, event), 1)
    case 'arrived': {
      if (state.known.includes(event.id)) return state
      const { place, node, drawnAt, version, now, touched } = event
      const known = [...state.known, event.id].slice(-KNOWN_MAX)
      const moved = state.place != null && state.place.key !== place.key
      const here = moved ? visit(state, place, event) : state
      const next: ScreensState = {
        ...here, place, known, ahead: null, other: false, ask: null, kept: keep(state.kept, place.key, { node, version: drawnAt, at: now }),
      }
      // Asked for before the person's last change was made: not shown, and asked for again.
      if (drawnAt !== version && state.place != null && here.tries < ASK_MAX) return ask(next, here.tries + 1)
      if (moved || here.from !== 'kept') return { ...next, node, from: 'server' }
      // The answer behind a copy. Untouched, the screen starts anew from it. A live one changes under the
      // person's hands. Anything else (an editor) stays: its texts and the version they are saved
      // against have to come from the same answer, or a save would overwrite someone else's.
      if (LIVE.test(place.path) ? !touched.any : !touched.edited) return { ...next, node, from: 'server', mount: next.mount + 1 }
      return LIVE.test(place.path) ? { ...next, node, from: 'server' } : { ...next, from: 'server' }
    }
    case 'answered':
      if (state.ask == null) return state
      if (!event.other && state.tries < ASK_MAX) return ask(state, state.tries + 1)
      return { ...state, ask: null, other: event.other || state.node == null, kept: without(state.kept, state.place?.key) }
    case 'outdated':
      return state.from === 'kept' ? { ...state, node: null, from: 'server', mount: state.mount + 1 } : state
    case 'again':
      return ask(state, 1)
    case 'ahead':
      return { ...state, ahead: event.place }
    case 'forget':
      return { ...state, node: null, from: 'server', ask: null, other: true, kept: new Map() }
  }
}
