import { readCareBoard } from '@fa/core/inquiries/care-board'
import { CareScreen } from '@/components/care/care-screen'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async () => <CareScreen board={await readCareBoard()} />)
