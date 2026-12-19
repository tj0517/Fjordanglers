'use client'

/** The old panel's side of the shared Pages editor (FA-A.30): its own server actions, each behind requireAdmin(). */
import type { ReactNode } from 'react'
import { CmsProvider, type CmsActions } from '@fa/ui/cms/cms-context'
import { setExperienceCmsLive } from '@/actions/experience-cms'
import { saveHubFields } from '@/actions/hubs'
import * as calendars from '@/actions/hub-season-calendar'
import * as landing from '@/actions/landing'
import * as waters from '@/actions/map-waters'
import * as storage from '@/actions/storage-picker'
import { OLD_PANEL_LINKS } from '@/lib/cms/old-panel-links'

const ACTIONS: CmsActions = { ...landing, ...calendars, ...waters, ...storage, saveHubFields, setExperienceCmsLive }

export function OldPanelCms({ children }: { children: ReactNode }) {
  return <CmsProvider actions={ACTIONS} links={OLD_PANEL_LINKS}>{children}</CmsProvider>
}
