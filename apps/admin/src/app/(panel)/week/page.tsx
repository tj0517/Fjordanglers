import { readWeek } from '@fa/core/money/read'
import { WeekScreen } from '@/components/money/week-screen'
import { ownerPage } from '@/lib/panel-page'

export default ownerPage(async () => <WeekScreen data={await readWeek()} />)
