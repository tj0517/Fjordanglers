import type { MouseEvent } from 'react'
import { Link } from '@/components/ui/link'

export interface TabItem<Key extends string = string> {
  key:    Key
  label:  string
  /** The number beside the name; null or undefined shows none. */
  count?: number | null
  /** A dot after the number, with these words for it ("client wrote, unread"): something inside the tab waits for a look. */
  note?:  string | null
  /** For a tab that is a route of its own (/pages/shared); otherwise the tab is `?tab=key` of `path`. */
  href?:  string
}

/**
 * The tab the address asks for (`?tab=…`); anything unknown is the first one. A tab only chooses what
 * is drawn: who may see it is decided by the page's guard, never here.
 */
export function pickTab<Key extends string>(value: string | string[] | undefined, keys: readonly Key[]): Key {
  return keys.find(key => key === value) ?? keys[0]
}

/** The address of a tab: the first one is the bare path, so a link without `?tab` stays the same screen. */
export function tabHref(path: string, key: string, first: string, keep: Record<string, string | undefined> = {}): string {
  const query = new URLSearchParams()
  if (key !== first) query.set('tab', key)
  for (const [name, value] of Object.entries(keep)) if (value != null && value !== '') query.set(name, value)
  const text = query.toString()
  return text === '' ? path : `${path}?${text}`
}

interface TabsProps<Key extends string> {
  items:  TabItem<Key>[]
  active: Key
  /** The path of the screen, without the query. */
  path:   string
  /** Parts of the address every tab keeps (a search, a period). */
  keep?:  Record<string, string | undefined>
  /**
   * For a screen that already holds every tab's rows in the browser: a plain click calls this and goes
   * nowhere; the screen switches at once and writes the address itself. The links stay links (a reload,
   * a new tab of the browser and a copied link work as without it).
   */
  onPick?: (key: Key) => void
}

/** Tabs as links, drawn on the server: a reload and a link sent to someone open the same tab. On a phone they scroll sideways. */
export function Tabs<Key extends string>({ items, active, path, keep, onPick }: TabsProps<Key>) {
  const pick = (key: Key) => (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onPick?.(key)
  }
  return (
    <nav aria-label="Tabs" className="-mx-4 flex gap-5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:gap-6 lg:px-0">
      {items.map(({ key, label, count, note, href }) => {
        const on = key === active
        return (
          <Link
            key={key} href={href ?? tabHref(path, key, items[0].key, keep)} data-tab={key} aria-current={on ? 'page' : undefined} scroll={false}
            onClick={onPick == null ? undefined : pick(key)}
            className={`flex h-11 items-center gap-2 whitespace-nowrap border-b-2 text-sm lg:h-10 ${on ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted hover:text-primary'}`}
          >
            {label}
            {count != null && <Count>{count}</Count>}
            {note != null && note !== '' && <span role="img" aria-label={note} title={note} data-note={note} className="size-2 rounded-full bg-primary" />}
          </Link>
        )
      })}
    </nav>
  )
}

/** The small number beside a tab or a title. */
function Count({ children }: { children: number }) {
  return <span className="rounded-[4px] bg-line-soft px-1.5 py-px text-xs font-medium text-subtle">{children}</span>
}
