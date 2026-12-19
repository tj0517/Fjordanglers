import type { CmsLinks } from '@fa/ui/cms/links'
import { publicSiteUrl } from './public-site'

/** Where the shared Pages editor lives in this panel. */
export function panelLinks(): CmsLinks {
  return {
    home: null,
    pages: '/pages',
    offerSwitch: null,
    hubs: null,
    hubCalendar: '/pages/shared',
    site: publicSiteUrl(),
    preview: 'signed',
  }
}
