/** The panel's sections, in menu order (tj, 2026-12-16). The menu and the return-path allowlist read this list. */
export const SECTIONS = [
  { label: 'Inquiries', href: '/inquiries' },
  { label: 'Guides', href: '/guides' },
  { label: 'Pages', href: '/pages' },
  { label: 'Numbers', href: '/numbers' },
  { label: 'Bot settings', href: '/bot-settings' },
] as const

/** Where the panel opens after sign-in. */
export const HOME_PATH = '/inquiries'
