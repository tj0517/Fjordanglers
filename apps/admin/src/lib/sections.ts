import type { StaffRole } from '@fa/db/auth/guards'

/** The panel's sections, in menu order (tj, 2026-12-16; "Today" first, 2026-12-25). The menu and the return-path allowlist read this list. */
export const SECTIONS = [
  { label: 'Today', href: '/today', ownerOnly: false },
  { label: 'Inquiries', href: '/inquiries', ownerOnly: false },
  { label: 'Opieka', href: '/care', ownerOnly: false },
  { label: 'Guides', href: '/guides', ownerOnly: false },
  { label: 'Pages', href: '/pages', ownerOnly: false },
  { label: '2027 page', href: '/season-page', ownerOnly: false },
  { label: 'Blog', href: '/blog', ownerOnly: false },
  { label: 'Reviews', href: '/reviews', ownerOnly: false },
  { label: 'Emails', href: '/emails', ownerOnly: false },
  { label: 'Newsletter', href: '/newsletter', ownerOnly: false },
  { label: 'Destinations', href: '/destinations', ownerOnly: false },
  { label: 'Quality', href: '/quality', ownerOnly: false },
  { label: 'Week', href: '/week', ownerOnly: true },
  { label: 'Finances', href: '/finances', ownerOnly: true },
  { label: 'Ads', href: '/ads', ownerOnly: true },
  { label: 'Numbers', href: '/numbers', ownerOnly: true },
  { label: 'Bot settings', href: '/bot-settings', ownerOnly: false },
] as const

/** What the menu shows. It hides, it does not protect: the page itself is behind ownerPage(). */
export function sectionsFor(role: StaffRole) {
  return SECTIONS.filter(({ ownerOnly }) => role === 'admin' || !ownerOnly)
}

/** Where the panel opens after sign-in. */
export const HOME_PATH = '/today'
