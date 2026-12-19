import type { CmsLinks } from '@fa/ui/cms/links'

/** Where the shared Pages editor lives in the old panel. The same app as the site, so previews open by path. */
export const OLD_PANEL_LINKS: CmsLinks = {
  home: { label: 'Admin', href: '/admin' },
  pages: '/admin/pages',
  offerSwitch: '/admin/experiences/{offer}',
  hubs: { label: 'Hubs', href: '/admin/hubs' },
  hubCalendar: '/admin/hubs/{hub}#season-calendar',
  site: '',
  preview: 'session',
}
