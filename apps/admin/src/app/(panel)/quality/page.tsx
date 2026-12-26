import { warsawToday } from '@fa/core/inquiries/dates'
import { readQuality } from '@fa/core/quality/read'
import { QualityScreen } from '@/components/quality/quality-screen'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async () => <QualityScreen data={await readQuality()} year={warsawToday().slice(0, 4)} now={Date.now()} />)
