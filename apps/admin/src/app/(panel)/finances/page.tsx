import { readFinances } from '@fa/core/money/read'
import { FinancesScreen } from '@/components/money/finances-screen'
import { ownerPage } from '@/lib/panel-page'

export default ownerPage(async () => <FinancesScreen data={await readFinances()} />)
