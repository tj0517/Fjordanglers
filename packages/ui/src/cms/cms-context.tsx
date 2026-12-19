'use client'

/**
 * What the shared Pages editor gets from the app around it (FA-A.30): the app's own server actions —
 * each checks its caller, `requireAdmin()` in the old panel, `requireStaff()` in the new one — and where
 * its screens live (./links.ts). The editor never imports an app.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type * as hub from '@fa/db/cms/hub-write'
import type * as landing from '@fa/db/cms/landing-write'
import type * as waters from '@fa/db/cms/map-waters-write'
import type * as version from '@fa/db/cms/offer-version-write'
import type * as calendar from '@fa/db/cms/season-calendar-write'
import type * as storage from '@fa/db/cms/storage-picker'
import type { ActionOf } from '@fa/db/cms/writer'
import type { CmsLinks } from './links'

type LandingWrites =
  | 'saveLandingPage' | 'saveLandingSection' | 'setLandingSectionVisible' | 'reorderLandingSections' | 'deleteLandingSection'
  | 'createSharedSection' | 'saveSharedSection' | 'deleteSharedSection' | 'addSharedSectionToPage' | 'saveSectionAsShared'
  | 'detachSharedSection' | 'saveSharedSectionPlacement' | 'setLandingPageSeasonCalendar'
type Uploads = 'requestLandingUploadUrl' | 'requestHubCalendarUploadUrl' | 'requestSharedSectionUploadUrl'
type CalendarWrites = 'createSeasonCalendar' | 'saveSeasonCalendar' | 'setDefaultSeasonCalendar' | 'deleteSeasonCalendar'
type WaterWrites = 'addWaterToPage' | 'removeWaterFromPage' | 'moveWaterOnPage' | 'saveMapWater'

export type CmsActions =
  & { [K in LandingWrites]: ActionOf<(typeof landing)[K]> }
  & Pick<typeof landing, Uploads>
  & { [K in CalendarWrites]: ActionOf<(typeof calendar)[K]> }
  & { [K in WaterWrites]: ActionOf<(typeof waters)[K]> }
  & Pick<typeof waters, 'searchWaterCatalog'>
  & Pick<typeof storage, 'listPickerBuckets' | 'listStorageFolder' | 'copyStoragePhoto' | 'copyStoragePhotoToHub'>
  & { saveHubFields: ActionOf<typeof hub.saveHubFields>; setExperienceCmsLive: ActionOf<typeof version.setExperienceCmsLive> }

type Cms = { actions: CmsActions; links: CmsLinks }

const Ctx = createContext<Cms | null>(null)

export function CmsProvider({ actions, links, children }: Cms & { children: ReactNode }) {
  const value = useMemo(() => ({ actions, links }), [actions, links])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCms(): Cms {
  const cms = useContext(Ctx)
  if (cms == null) throw new Error('useCms outside CmsProvider')
  return cms
}
