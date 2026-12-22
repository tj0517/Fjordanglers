import { readCareBoard } from '@fa/core/inquiries/care-board'
import { CARE_TABS, CareScreen } from '@/components/care/care-screen'
import { pickTab } from '@/components/ui/tabs'
import { staffPage } from '@/lib/panel-page'

type Search = Record<string, string | string[] | undefined>

export default staffPage<{ searchParams?: Promise<Search> }>(async ({ searchParams }) => {
  const [board, search] = await Promise.all([readCareBoard(), searchParams])
  return <CareScreen board={board} tab={pickTab(search?.tab, CARE_TABS)} />
})
