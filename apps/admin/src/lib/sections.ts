import type { StaffRole } from '@fa/db/auth/guards'

// The names of the cookies stand here, not beside the menu: on the server an import from a 'use client' file is
// a reference, not the text, and a cookie compared with it is never found.
/** '1' while the side menu shows icons only. */
export const NAV_COOKIE = 'fa_nav_folded'
/** The open groups of the menu, read with openGroupsOf(). */
export const GROUPS_COOKIE = 'fa_nav_open'

/** The groups of the menu, in menu order (tj, 2026-12-26). */
export const GROUPS = { site: 'Site', mail: 'Mail', money: 'Money' } as const
export type GroupKey = keyof typeof GROUPS

/** The panel's sections, in menu order (tj, 2026-12-26); those of a group stand together. The menu and the return-path allowlist read this list. */
export const SECTIONS = [
  { label: 'Today', href: '/today', ownerOnly: false, group: null },
  { label: 'Inquiries', href: '/inquiries', ownerOnly: false, group: null },
  { label: 'Opieka', href: '/care', ownerOnly: false, group: null },
  { label: 'Guides', href: '/guides', ownerOnly: false, group: null },
  { label: 'Pages', href: '/pages', ownerOnly: false, group: 'site' },
  { label: '2027 page', href: '/season-page', ownerOnly: false, group: 'site' },
  { label: 'Blog', href: '/blog', ownerOnly: false, group: 'site' },
  { label: 'Reviews', href: '/reviews', ownerOnly: false, group: 'site' },
  { label: 'Emails', href: '/emails', ownerOnly: false, group: 'mail' },
  { label: 'Newsletter', href: '/newsletter', ownerOnly: false, group: 'mail' },
  { label: 'Week', href: '/week', ownerOnly: true, group: 'money' },
  { label: 'Finances', href: '/finances', ownerOnly: true, group: 'money' },
  { label: 'Ads', href: '/ads', ownerOnly: true, group: 'money' },
  { label: 'Numbers', href: '/numbers', ownerOnly: true, group: 'money' },
  { label: 'Destinations', href: '/destinations', ownerOnly: false, group: 'money' },
  { label: 'Quality', href: '/quality', ownerOnly: false, group: 'money' },
  { label: 'Bot settings', href: '/bot-settings', ownerOnly: false, group: null },
] as const

export type Section = (typeof SECTIONS)[number]

/** A line of the menu: a section of its own, or a group with the sections this role has in it. */
export type MenuItem = { group: null; section: Section } | { group: GroupKey; sections: Section[] }

/** What the menu shows. It hides, it does not protect: the page itself is behind ownerPage(). */
export function menuFor(role: StaffRole): MenuItem[] {
  const items: MenuItem[] = []
  for (const section of SECTIONS.filter(({ ownerOnly }) => role === 'admin' || !ownerOnly)) {
    const last = items.at(-1)
    if (section.group == null) items.push({ group: null, section })
    else if (last?.group === section.group) last.sections.push(section)
    else items.push({ group: section.group, sections: [section] })
  }
  return items
}

/** The section an address belongs to; undefined for one of none. */
export const sectionAt = (path: string): Section | undefined => SECTIONS.find(({ href }) => path === href || path.startsWith(`${href}/`))

const GROUP_KEYS = Object.keys(GROUPS).filter((key): key is GroupKey => key in GROUPS)

/** Which groups are open, as the browser remembers them ("site.money"). What it sends is not to be trusted: only the names of our groups count. */
export function openGroupsOf(remembered: string | undefined): GroupKey[] {
  const names = (remembered ?? '').split('.')
  return GROUP_KEYS.filter(key => names.includes(key))
}

/** Where the panel opens after sign-in. */
export const HOME_PATH = '/today'
