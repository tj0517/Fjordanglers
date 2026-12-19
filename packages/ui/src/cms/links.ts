/**
 * Where the Pages editor lives in each app (FA-A.30). The old panel and the public site are one app,
 * so there a preview is a path and an admin's session; the new panel is a separate deployment, so its
 * preview goes through its own route, which signs a short-lived link. Plain data: it crosses from
 * server to client components.
 */
export type CmsLinks = {
  /** The breadcrumb before "Pages"; null when Pages is a section of its own. */
  home: { label: string; href: string } | null
  /** The editor's base address: `<pages>/<id>`, `<pages>/shared`. */
  pages: string
  /** Where an offer's page is switched between old and new, `{offer}` being its id; null = on the page's own screen. */
  offerSwitch: string | null
  /** The list the hub settings belong to; null = they are reached from Pages. */
  hubs: { label: string; href: string } | null
  /** Where a hub's season calendars are edited; `{hub}`, if there, is the hub's slug. */
  hubCalendar: string
  /** The public site's origin; '' when the editor runs on the site itself. */
  site: string
  preview: 'session' | 'signed'
}

/** The preview of a page; null when its address cannot be built. Open it in a new tab with a plain <a>: a prefetch would sign a link nobody asked for. */
export function previewHref(links: CmsLinks, page: { id: string; path: string | null }): string | null {
  if (page.path == null) return null
  return links.preview === 'signed' ? `${links.pages}/${page.id}/preview` : `${page.path}/preview`
}

export function hubCalendarHref(links: CmsLinks, hubSlug: string): string {
  return links.hubCalendar.replace('{hub}', hubSlug)
}
