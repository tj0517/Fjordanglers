'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { Link } from '@/components/ui/link'
import { BadgeCheck, Bot, CalendarCheck, ChartColumn, ChevronDown, ChevronRight, Coins, Globe, HeartHandshake, LayoutTemplate, Mail, Mails, MapPin, Megaphone, Menu, MessageSquare, Newspaper, PanelLeftClose, PanelLeftOpen, PenLine, Star, Target, Ticket, Users, Wallet, X } from 'lucide-react'
import type { StaffRole } from '@fa/db/auth/guards'
import type { CmsLinks } from '@fa/ui/cms/links'
import { GROUPS, menuFor, sectionAt, type GroupKey, type Section } from '@/lib/sections'
import { LogoutButton } from './logout-button'
import { PanelCms } from './pages/panel-cms'
import { ReadMarksProvider } from './read-marks'
import { ScreenArea, ScreensProvider, usePathAhead } from './screens'
import logo from './white-logo.png'

const ICONS: Record<Section['href'], typeof Users> = {
  '/today': CalendarCheck,
  '/inquiries': MessageSquare,
  '/care': HeartHandshake,
  '/guides': Users,
  '/pages': LayoutTemplate,
  '/season-page': Ticket,
  '/blog': PenLine,
  '/reviews': Star,
  '/emails': Mail,
  '/newsletter': Newspaper,
  '/destinations': MapPin,
  '/quality': BadgeCheck,
  '/week': Target,
  '/finances': Wallet,
  '/ads': Megaphone,
  '/numbers': ChartColumn,
  '/bot-settings': Bot,
}

const GROUP_ICONS: Record<GroupKey, typeof Users> = { site: Globe, mail: Mails, money: Coins }

/** '1' while the side menu shows icons only. */
export const NAV_COOKIE = 'fa_nav_folded'
/** The open groups of the menu, read with openGroupsOf(). */
export const GROUPS_COOKIE = 'fa_nav_open'

const remember = (cookie: string, value: string) => { document.cookie = `${cookie}=${value}; path=/; max-age=31536000; samesite=lax` }

/** How much is on the person's own "Today"; null when it could not be read. A new promise each time the server draws the menu. */
type TodayCount = Promise<number | null>

const PublishToday = createContext<(count: number) => void>(() => {})

/**
 * Drawn by the "Today" screen: the number in the menu is then the one of the list beside it. The menu
 * itself is drawn once and stays while the person moves between screens, so its own number may be old.
 */
export function TodayCountIs({ count }: { count: number }) {
  const publish = useContext(PublishToday)
  useEffect(() => { publish(count) }, [publish, count])
  return null
}

/** `pages`: for the editor of the section "Pages"; it stands around every screen, because the frame draws them. */
interface FrameProps { name: string; role: StaffRole; folded: boolean; openGroups: GroupKey[]; today: TodayCount; pages: CmsLinks; children: React.ReactNode }

/** The fixed frame of every screen: the side menu, the top bar, and on a phone the same menu sliding out. */
export function PanelFrame({ pages, ...frame }: FrameProps) {
  return <PanelCms links={pages}><ReadMarksProvider><ScreensProvider><Frame {...frame} /></ScreensProvider></ReadMarksProvider></PanelCms>
}

function Frame({ name, role, folded: foldedAtStart, openGroups: openAtStart, today, children }: Omit<FrameProps, 'pages'>) {
  const [folded, setFolded] = useState(foldedAtStart)
  const [groups, toggleGroup] = useOpenGroups(openAtStart)
  const [open, setOpen] = useState(false)
  // The number arrives after the menu (FA-A.43); the list of "Today" on the screen knows better than one read before it.
  const [todayCount, setTodayCount] = useState<number | null>(null)
  const listedFor = useRef<TodayCount>(null)
  const publishToday = useCallback((count: number) => { listedFor.current = today; setTodayCount(count) }, [today])
  useEffect(() => {
    let current = true
    void today.then((count) => { if (current && listedFor.current !== today) setTodayCount(count) })
    return () => { current = false }
  }, [today])

  function fold() {
    const next = !folded
    setFolded(next)
    remember(NAV_COOKIE, next ? '1' : '0')
  }

  return (
    <div className="min-h-screen bg-background lg:flex">
      <aside data-folded={folded} className={`sticky top-0 hidden h-screen flex-none flex-col bg-primary text-menu-text lg:flex ${folded ? 'w-14' : 'w-56'}`}>
        <div className={`flex h-13 flex-none items-center border-b border-menu-line ${folded ? 'px-3.5' : 'px-4'}`}>
          <Logo folded={folded} />
        </div>
        <SectionLinks role={role} folded={folded} today={todayCount} groups={groups} onToggle={toggleGroup} />
        <button
          type="button" onClick={fold} aria-label={folded ? 'Expand menu' : undefined} title={folded ? 'Expand menu' : undefined}
          className={`mx-2 mb-3 flex h-9 cursor-pointer items-center gap-3 rounded-control text-sm hover:text-surface ${folded ? 'w-10 justify-center' : 'px-3'}`}
        >
          {folded ? <PanelLeftOpen size={16} strokeWidth={1.7} aria-hidden /> : <PanelLeftClose size={16} strokeWidth={1.7} aria-hidden />}
          {!folded && 'Collapse'}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 flex-none items-center justify-end gap-4 border-b border-line bg-surface px-1 text-[13px] lg:h-13 lg:px-8">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open navigation" className="mr-auto flex size-11 cursor-pointer items-center justify-center text-primary lg:hidden">
            <Menu size={20} strokeWidth={1.7} aria-hidden />
          </button>
          <span className="hidden text-muted lg:inline">{name}</span>
          <LogoutButton className="hidden min-h-9 text-muted hover:text-primary lg:flex" />
        </header>
        <main className="flex min-w-0 flex-1 flex-col"><PublishToday value={publishToday}><ScreenArea>{children}</ScreenArea></PublishToday></main>
      </div>

      {open && (
        <div className="lg:hidden">
          <div className="fixed inset-0 z-40 bg-scrim/70" onClick={() => setOpen(false)} />
          <div className="fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col bg-primary text-menu-text shadow-drawer">
            <div className="flex h-14 flex-none items-center justify-between border-b border-menu-line pl-4 pr-1">
              <Logo folded={false} />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation" className="flex size-11 cursor-pointer items-center justify-center text-surface">
                <X size={20} strokeWidth={1.7} aria-hidden />
              </button>
            </div>
            <SectionLinks role={role} folded={false} today={todayCount} groups={groups} onToggle={toggleGroup} tall onNavigate={() => setOpen(false)} />
            <div className="border-t border-menu-line px-5 py-3">
              <p>{name}</p>
              <LogoutButton className="min-h-11 hover:text-surface" />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * The open groups. A click opens or closes one. Entering a screen opens its group, which then stays open
 * until it is clicked closed (tj, 2026-12-26). The browser remembers what is open, for the next page load.
 */
function useOpenGroups(atStart: GroupKey[]): [GroupKey[], (group: GroupKey) => void] {
  const section = sectionAt(usePathAhead())
  const [entered, setEntered] = useState<Section>()
  const [open, setOpen] = useState(atStart)
  if (section !== entered) {
    setEntered(section)
    if (section?.group != null && !open.includes(section.group)) setOpen([...open, section.group])
  }
  useEffect(() => { remember(GROUPS_COOKIE, open.join('.')) }, [open])
  return [open, group => setOpen(now => (now.includes(group) ? now.filter(key => key !== group) : [...now, group]))]
}

/** The whole logo, or its mark alone when the menu is folded. */
function Logo({ folded }: { folded: boolean }) {
  const image = <Image src={logo} alt="FjordAnglers" className="h-[26px] w-auto max-w-none" priority />
  return folded ? <div className="w-7 overflow-hidden">{image}</div> : image
}

interface LinksProps {
  role: StaffRole; folded: boolean; today: number | null; groups: GroupKey[]; onToggle: (group: GroupKey) => void
  /** On a phone. */
  tall?: boolean; onNavigate?: () => void
}

const lineClass = (folded: boolean, tall: boolean, lit: boolean) =>
  `flex flex-none items-center gap-3 rounded-control text-sm hover:text-surface ${tall ? 'h-11' : 'h-9'} ${folded ? 'w-10 justify-center' : 'px-3'} ${lit ? 'bg-menu-line font-semibold text-surface' : ''}`

/** The sections this role has, some of them in groups. It hides, it does not protect: every page has its own guard. */
function SectionLinks({ role, folded, today, groups, onToggle, tall = false, onNavigate }: LinksProps) {
  const here = sectionAt(usePathAhead())
  // The menu is on the page twice; useId() came out different on the server and in the browser.
  const id = tall ? 'phone-menu' : 'menu'
  const link = (section: Section, inGroup = false) => (
    <SectionLink key={section.href} section={section} active={section === here} count={section.href === '/today' ? today : null} folded={folded} tall={tall} inGroup={inGroup} onNavigate={onNavigate} />
  )

  return (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3" aria-label="Sections">
      {menuFor(role).map((item) => {
        if (item.group == null) return link(item.section)
        const { group, sections } = item
        const open = groups.includes(group)
        const Icon = GROUP_ICONS[group]
        const Chevron = open ? ChevronDown : ChevronRight
        return (
          <div key={group} data-group={group} className="flex flex-none flex-col gap-0.5">
            <button
              type="button" onClick={() => onToggle(group)} aria-expanded={open} aria-controls={open ? `${id}-${group}` : undefined}
              aria-label={folded ? GROUPS[group] : undefined} title={folded ? GROUPS[group] : undefined}
              // Closed over the open screen, the group is lit in its place.
              className={`cursor-pointer ${lineClass(folded, tall, !open && here?.group === group)}`}
            >
              <Icon size={16} strokeWidth={1.7} className="flex-none" aria-hidden />
              {!folded && <>{GROUPS[group]}<Chevron size={14} strokeWidth={1.7} className="ml-auto flex-none" aria-hidden /></>}
            </button>
            {open && (
              <div id={`${id}-${group}`} role="group" aria-label={GROUPS[group]} className={`flex flex-col gap-0.5 ${folded ? 'rounded-control bg-menu-line/40' : ''}`}>
                {sections.map(section => link(section, true))}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}

interface SectionLinkProps { section: Section; active: boolean; count: number | null; folded: boolean; tall: boolean; inGroup: boolean; onNavigate?: () => void }

function SectionLink({ section: { label, href }, active, count, folded, tall, inGroup, onNavigate }: SectionLinkProps) {
  const Icon = ICONS[href]
  const shown = count != null && count > 0 ? count : null
  const name = shown == null ? label : `${label} (${shown})`
  return (
    <Link
      href={href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
      aria-label={folded || shown != null ? name : undefined} title={folded ? name : undefined}
      className={`${lineClass(folded, tall, active)} ${inGroup && !folded ? 'ml-4' : ''}`}
    >
      <Icon size={16} strokeWidth={1.7} className="flex-none" aria-hidden />
      {!folded && label}
      {!folded && shown != null && <span className="ml-auto rounded-[4px] bg-menu-line px-1.5 py-px text-xs font-medium tabular-nums text-surface">{shown}</span>}
    </Link>
  )
}
