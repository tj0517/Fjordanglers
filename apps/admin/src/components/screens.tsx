'use client'

/**
 * The screens of the panel, one after another, without waiting (FA-A.43). A click changes the address at
 * once; the screen kept from before, or a skeleton, stands there until the server's answer takes its place.
 * What to show is decided in lib/screens.ts; this file ties it to the router and the browser.
 *
 * Every page is wrapped in <Screen> by staffPage() / ownerPage(), and every link of the panel is
 * components/ui/link.tsx, so a screen added later has all of this without doing anything.
 */
import {
  createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useTransition, type MouseEvent, type ReactNode,
} from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { currentDataVersion } from '@/lib/data-version'
import { NOTHING_YET, placeOf, screensAfter, type Place, type ScreensState, type Touched } from '@/lib/screens'
import { ScreenSkeleton } from './screen-skeleton'

/** How long the router may take to follow a click or Back before a skeleton says that it was heard. */
const AHEAD_MS = 80

type Arrive = (screen: { id: string; place: Place; node: ReactNode; drawnAt: string }) => void
interface Frame {
  state:  ScreensState
  arrive: Arrive
  touch:  (kind: Partial<Touched>) => void
  follow: (to: Place) => void
  settle: () => void
  /** Something Next drew came to stand there; call the answer when it goes. */
  stands: (what: 'screen' | 'other') => () => void
}

const FrameContext = createContext<Frame | null>(null)
const GoContext = createContext<((href: string, how?: { scroll?: boolean; replace?: boolean }) => void) | null>(null)
const PathContext = createContext<string | null>(null)

const nowIn = (location: Location) => placeOf(location.pathname, location.search.slice(1))
const usePlace = (): Place => placeOf(usePathname() ?? '', useSearchParams()?.toString() ?? '')

/** Around the whole frame: the menu needs to know where the person is going, the page area what to draw. */
export function ScreensProvider({ children }: { children: ReactNode }) {
  const { path, key } = usePlace()
  const [state, dispatch] = useReducer(screensAfter, NOTHING_YET)
  const here = useRef<string | null>(null)
  const touched = useRef<Touched>({ any: false, edited: false })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** What Next has drawn for the address: a screen of ours, something else ("Not found"), or nothing at all. */
  const drawn = useRef({ screen: 0, other: 0 })
  /** The router's own state of the screen on display, as it left it in the browser's history. Only handed back to it. */
  const router = useRef<unknown>(null)
  /** Where each address was scrolled to when it was left, where the page stands now, and what to do on arrival. */
  const scroll = useRef({ left: new Map<string, number>(), last: 0, next: 'top' as 'top' | 'stay' | number })

  /** The router has a moment to follow; after it the skeleton stands there. */
  const follow = useCallback((to?: Place) => {
    clearTimeout(timer.current)
    dispatch({ type: 'ahead', place: null })
    timer.current = setTimeout(() => {
      const place = to ?? nowIn(window.location)
      if (place.key !== here.current) dispatch({ type: 'ahead', place })
    }, AHEAD_MS)
  }, [])

  useLayoutEffect(() => {
    if (here.current === key) return
    const first = here.current == null
    here.current = key
    touched.current = { any: false, edited: false }
    dispatch({ type: 'visit', place: { path, key }, version: currentDataVersion(), now: Date.now() })
    if (!first && scroll.current.next === 'top') window.scrollTo(0, 0)
  }, [path, key])

  // "Send" and Back at once: the list comes back as it was, and must not stay so once the message has gone out.
  const copyOnDisplay = state.from === 'kept' && state.ask != null
  useEffect(() => {
    if (!copyOnDisplay) return
    const version = currentDataVersion()
    const watch = setInterval(() => { if (currentDataVersion() !== version && !touched.current.any) dispatch({ type: 'outdated' }) }, 50)
    return () => clearInterval(watch)
  }, [copyOnDisplay, key])

  // The router writes its state before the effects of the same pass run.
  useLayoutEffect(() => { router.current = window.history.state })

  // Back: to where the person was, once there is something to scroll. Then the next move starts at the top again.
  const shown = state.place?.key === key && state.node != null
  useLayoutEffect(() => {
    if (!shown) return
    if (typeof scroll.current.next === 'number') window.scrollTo(0, scroll.current.next)
    scroll.current.next = 'top'
  }, [shown, key])

  useEffect(() => {
    const scrolled = () => { scroll.current.last = window.scrollY }
    const back = (event: PopStateEvent) => {
      if (here.current != null) scroll.current.left.set(here.current, scroll.current.last)
      const to = nowIn(window.location).key
      scroll.current.next = scroll.current.left.get(to) ?? 'stay'
      if (to !== here.current && event.state != null && router.current != null) {
        // Back goes the way of a click. On its own the router would first look for the screen as this entry of the
        // history remembers it; after a save, or once a filter wrote itself to the address, it has it no more and
        // loads the whole page. With the state on display it only takes over the address, and <Ask> asks once.
        event.stopImmediatePropagation()
        window.history.replaceState(router.current, '', window.location.href)
        window.history.replaceState(null, '', window.location.href)
      }
      follow()
    }
    // The browser may bring back a whole page it had put aside, with what was on it: it is asked for anew.
    const restored = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload() }
    window.addEventListener('scroll', scrolled, { passive: true })
    window.addEventListener('popstate', back, { capture: true })
    window.addEventListener('pageshow', restored)
    return () => {
      window.removeEventListener('scroll', scrolled)
      window.removeEventListener('popstate', back, { capture: true })
      window.removeEventListener('pageshow', restored)
      clearTimeout(timer.current)
    }
  }, [follow])

  const go = useCallback((href: string, { scroll: toTop = true, replace = false }: { scroll?: boolean; replace?: boolean } = {}) => {
    const to = new URL(href, window.location.href)
    const from = here.current
    if (from != null) scroll.current.left.set(from, window.scrollY)
    scroll.current.next = toTop ? 'top' : 'stay'
    if (to.href !== window.location.href) window.history[replace ? 'replaceState' : 'pushState'](null, '', to)
    if (placeOf(to.pathname, to.search.slice(1)).key === from) {
      // The same screen, asked for by hand.
      if (toTop) window.scrollTo(0, 0)
      dispatch({ type: 'again' })
    }
    follow()
  }, [follow])

  const actions = useMemo(() => ({
    arrive: (screen: Parameters<Arrive>[0]) => {
      router.current = window.history.state
      dispatch({ type: 'arrived', ...screen, version: currentDataVersion(), now: Date.now(), touched: touched.current })
    },
    touch:  (kind: Partial<Touched>) => { touched.current = { ...touched.current, any: true, ...kind } },
    settle: () => {
      router.current = window.history.state
      const { screen, other } = drawn.current
      dispatch(screen === 0 && other === 0 ? { type: 'forget' } : { type: 'answered', other: other > 0 })
    },
    stands: (what: 'screen' | 'other') => {
      drawn.current[what]++
      return () => {
        drawn.current[what]--
        // The next one, if there is one, stands there by the end of this commit. Nothing at all: the page
        // refused whoever is asking now, and nothing of what was read before may stay.
        queueMicrotask(() => { if (drawn.current.screen === 0 && drawn.current.other === 0) dispatch({ type: 'forget' }) })
      }
    },
  }), [])
  const frame = useMemo(() => ({ state, follow, ...actions }), [state, follow, actions])

  return (
    <GoContext value={go}>
      <PathContext value={state.ahead?.path ?? path}><FrameContext value={frame}>{children}</FrameContext></PathContext>
    </GoContext>
  )
}

/** The path the person is on, or on the way to. */
export const usePathAhead = () => useContext(PathContext) ?? ''
/** Opens an address of the panel as a link does. Null outside the panel's frame. */
export const useGo = () => useContext(GoContext)

const FIELD = 'a, button, input, select, textarea, summary, label, [role="button"], [contenteditable]'
const editing = (target: EventTarget) => target instanceof Element && target.closest(FIELD) != null && target.closest('input[type="search"]') == null

/** The part of the frame where the screens stand. `children`: what Next drew for the address. */
export function ScreenArea({ children }: { children: ReactNode }) {
  const frame = useContext(FrameContext)
  const address = usePathname()
  const query = useSearchParams()?.toString() ?? ''
  if (frame == null) return children
  const { state, touch, settle, follow } = frame
  const waiting = state.ahead != null
  const drawnByNext = state.inPlace || state.other
  // For one pass after a click the address is new and the question still the old one: nothing is asked then.
  const settled = placeOf(address, query).key === state.place?.key
  const act = (event: { target: EventTarget }) => touch(editing(event.target) ? { edited: true } : {})
  // The Pages editor is shared with the old panel and has plain Next links: the router takes such a click over
  // and holds the old screen until the new one is here. The skeleton comes in for those too. The panel's own
  // links are left out: they tell by themselves, and a tab may call its click off (ui/tabs.tsx).
  const clicked = (event: MouseEvent) => {
    const link = event.defaultPrevented && event.target instanceof Element ? event.target.closest('a') : null
    if (link != null && link.dataset.panelLink == null && link.target === '' && link.origin === window.location.origin) follow(placeOf(link.pathname, link.search.slice(1)))
  }

  return (
    <div className="contents" onClick={clicked} onPointerDownCapture={act} onKeyDownCapture={act} onInputCapture={act} onWheelCapture={() => touch({})} onTouchMoveCapture={() => touch({})}>
      <div className={drawnByNext && !waiting ? 'contents' : 'hidden'}>{children}</div>
      {!drawnByNext && state.node != null && <div className={waiting ? 'hidden' : 'contents'}><Fragment key={state.mount}>{state.node}</Fragment></div>}
      {(waiting || (!drawnByNext && state.node == null)) && <ScreenSkeleton path={state.ahead?.path ?? address} />}
      {state.ask != null && <Ask key={state.ask} address={!settled ? null : query === '' ? address : `${address}?${query}`} onSettled={settle} />}
    </div>
  )
}

/** Asks the server for the address on display. Only the page is read again, not the frame around it. */
function Ask({ address, onSettled }: { address: string | null; onSettled: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const asked = useRef(false)
  // Again when the filters of a list wrote themselves to the address meanwhile: that calls the question off.
  useEffect(() => { if (address != null) start(() => router.replace(address, { scroll: false })) }, [router, address])
  useEffect(() => {
    if (pending) asked.current = true
    else if (asked.current) { asked.current = false; onSettled() }
  }, [pending, onSettled])
  return null
}

/** What staffPage() / ownerPage() put around a page: hands it to the frame, which decides where it stands. */
export function Screen({ id, drawnAt, children }: { id: string; drawnAt: string; children: ReactNode }) {
  const frame = useContext(FrameContext)
  const { path, key } = usePlace()
  const arrive = frame?.arrive
  useLayoutEffect(() => { arrive?.({ id, place: { path, key }, node: children, drawnAt }) }, [arrive, id, path, key, children, drawnAt])
  const stands = frame?.stands
  useLayoutEffect(() => stands?.('screen'), [stands])
  if (frame == null) return children
  const { state } = frame
  return state.inPlace ? <Fragment key={state.mount}>{state.node ?? children}</Fragment> : null
}

/** Stands on a screen that is not a page of its own ("Not found"), so that it is shown and not waited for. */
export function NotAScreen() {
  const stands = useContext(FrameContext)?.stands
  useLayoutEffect(() => stands?.('other'), [stands])
  return null
}
