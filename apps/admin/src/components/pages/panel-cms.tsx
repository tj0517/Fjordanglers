'use client'

/** The panel's side of the shared Pages editor: its own server actions, each behind requireStaff(). */
import type { ReactNode } from 'react'
import { CmsProvider, type CmsActions } from '@fa/ui/cms/cms-context'
import type { CmsLinks } from '@fa/ui/cms/links'
import * as actions from '@/actions/pages'

const ACTIONS: CmsActions = { ...actions }

export function PanelCms({ links, children }: { links: CmsLinks; children: ReactNode }) {
  return <CmsProvider actions={ACTIONS} links={links}>{children}</CmsProvider>
}
