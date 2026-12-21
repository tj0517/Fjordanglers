'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BarChart2, Bot, HeartHandshake, LayoutTemplate, Mail, Menu, MessageSquare, Ticket, Users, X } from 'lucide-react'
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
  '/numbers': BarChart2,
  '/bot-settings': Bot,
}

const LOGOUT_ON_NAVY = 'px-3 py-2 text-white/55 hover:text-white'

export function PanelHeader({ name, role }: { name: string; role: StaffRole }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between h-14 px-4 lg:px-5 bg-primary border-b border-white/8">
        <Image src={logo} alt="FjordAnglers" className="h-7 w-auto" priority />
        <div className="hidden lg:flex items-center gap-2">
          <span className="text-sm f-body text-white/55">{name}</span>
          <LogoutButton className={LOGOUT_ON_NAVY} />
        </div>
        <button onClick={() => setOpen(true)} className="lg:hidden p-2 rounded-xl text-white bg-white/8 cursor-pointer" aria-label="Open navigation">
          <Menu size={18} strokeWidth={1.6} />
        </button>
      </header>

      {open && (
        <div className="lg:hidden">
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setOpen(false)} />
          <div className="fixed top-0 left-0 bottom-0 z-50 w-64 flex flex-col bg-primary shadow-[4px_0_24px_rgba(0,0,0,0.3)]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
              <Brand />
              <button onClick={() => setOpen(false)} className="p-1.5 rounded-lg text-white/60 bg-white/8 cursor-pointer" aria-label="Close navigation">
                <X size={16} strokeWidth={1.6} />
              </button>
            </div>
            <SectionLinks role={role} onNavigate={() => setOpen(false)} />
            <div className="px-3 py-3 border-t border-white/8">
              <p className="px-3 py-1 text-sm f-body text-white/55">{name}</p>
              <LogoutButton className={LOGOUT_ON_NAVY} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export function SectionLinks({ role, onNavigate }: { role: StaffRole; onNavigate?: () => void }) {
  const pathname = usePathname()

  return (
    <nav className="flex-1 px-3 py-3 flex flex-col gap-0.5 overflow-y-auto" aria-label="Sections">
      {sectionsFor(role).map(({ label, href }) => {
        const Icon = ICONS[href]
        const active = pathname === href || pathname.startsWith(`${href}/`)
        return (
          <Link
            key={href} href={href} onClick={onNavigate} aria-current={active ? 'page' : undefined}
            className={`flex items-center gap-3 py-2.5 px-3 rounded-xl text-sm f-body transition-all ${active ? 'text-accent bg-accent/12 font-semibold' : 'text-white/55'}`}
          >
            <Icon size={16} strokeWidth={1.6} className={`flex-shrink-0 ${active ? 'text-accent' : 'text-white/30'}`} aria-hidden />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}

function Brand() {
  return (
    <span className="f-display font-bold text-[17px] leading-none text-white">
      Fjord<span className="text-accent">Anglers</span> Admin
    </span>
  )
}
