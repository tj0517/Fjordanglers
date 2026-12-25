'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bot, CalendarCheck, ChartColumn, HeartHandshake, LayoutTemplate, Mail, Megaphone, Menu, MessageSquare, Newspaper, PanelLeftClose, PanelLeftOpen, Ticket, Users, Wallet, X } from 'lucide-react'
import type { StaffRole } from '@fa/db/auth/guards'
import { sectionsFor, type SECTIONS } from '@/lib/sections'
import { LogoutButton } from './logout-button'
import logo from './white-logo.png'

const ICONS: Record<(typeof SECTIONS)[number]['href'], typeof Users> = {
  '/inquiries': MessageSquare,
  '/care': HeartHandshake,
  '/guides': Users,
  '/pages': LayoutTemplate,
  '/season-page': Ticket,
  '/emails': Mail,
  '/newsletter': Newspaper,
  '/week': CalendarCheck,
  '/finances': Wallet,
  '/ads': Megaphone,
  '/numbers': ChartColumn,
  '/bot-settings': Bot,
}

/** '1' while the side menu shows icons only. */
export const NAV_COOKIE = 'fa_nav_folded'

interface FrameProps { name: string; role: StaffRole; folded: boolean; children: React.ReactNode }

/** The fixed frame of every screen: the side menu, the top bar, and on a phone the same menu sliding out. */
export function PanelFrame({ name, role, folded: foldedAtStart, children }: FrameProps) {
  const [folded, setFolded] = useState(foldedAtStart)
  const [open, setOpen] = useState(false)

  function fold() {
    const next = !folded
    setFolded(next)
    document.cookie = `${NAV_COOKIE}=${next ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`
  }

  return (
    <div className="min-h-screen bg-background lg:flex">
      <aside data-folded={folded} className={`sticky top-0 hidden h-screen flex-none flex-col bg-primary text-menu-text lg:flex ${folded ? 'w-14' : 'w-56'}`}>
        <div className={`flex h-13 flex-none items-center border-b border-menu-line ${folded ? 'px-3.5' : 'px-4'}`}>
          <Logo folded={folded} />
        </div>
        <SectionLinks role={role} folded={folded} />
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
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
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
            <SectionLinks role={role} folded={false} tall onNavigate={() => setOpen(false)} />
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

/** The whole logo, or its mark alone when the menu is folded. */
function Logo({ folded }: { folded: boolean }) {
  const image = <Image src={logo} alt="FjordAnglers" className="h-[26px] w-auto max-w-none" priority />
  return folded ? <div className="w-7 overflow-hidden">{image}</div> : image
}

interface LinksProps { role: StaffRole; folded: boolean; tall?: boolean; onNavigate?: () => void }

/** The sections this role has. It hides, it does not protect: every page has its own guard. */
function SectionLinks({ role, folded, tall = false, onNavigate }: LinksProps) {
  const pathname = usePathname()

  return (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3" aria-label="Sections">
      {sectionsFor(role).map(({ label, href }) => {
        const Icon = ICONS[href]
        const active = pathname === href || pathname.startsWith(`${href}/`)
        return (
          <Link
            key={href} href={href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
            aria-label={folded ? label : undefined} title={folded ? label : undefined}
            className={`flex items-center gap-3 rounded-control text-sm hover:text-surface ${tall ? 'h-11' : 'h-9'} ${folded ? 'w-10 justify-center' : 'px-3'} ${active ? 'bg-menu-line font-semibold text-surface' : ''}`}
          >
            <Icon size={16} strokeWidth={1.7} className="flex-none" aria-hidden />
            {!folded && label}
          </Link>
        )
      })}
    </nav>
  )
}
