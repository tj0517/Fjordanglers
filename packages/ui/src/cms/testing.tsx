import type { ReactNode } from 'react'
import { CmsProvider, type CmsActions } from './cms-context'

/** For tests: the editor's surroundings with only the actions the test drives. */
export function TestCms({ actions, children }: { actions: Partial<CmsActions>; children: ReactNode }) {
  return (
    <CmsProvider
      actions={actions as CmsActions}
      links={{ home: null, pages: '/pages', offerSwitch: null, hubs: null, hubCalendar: '/pages/countries/{hub}', site: 'https://site.test', preview: 'signed' }}
    >
      {children}
    </CmsProvider>
  )
}
