import { readWeek } from '@fa/core/money/read'
import { WeekScreen } from '@/components/money/week-screen'
import { ownerPage } from '@/lib/panel-page'

/** `?edit=goals`: the goals are being typed. */
export default ownerPage<{ searchParams: Promise<Record<string, string | string[] | undefined>> }>(async ({ searchParams }) =>
  <WeekScreen data={await readWeek()} editing={(await searchParams).edit === 'goals'} />)
