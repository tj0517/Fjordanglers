import Link from 'next/link'
import { CARD } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { staffPage } from '@/lib/panel-page'

export default staffPage(() => (
  <>
    <PageHeader crumbs={[['Bot settings']]} label="FjordAnglers Admin" title="Bot settings" />
    <PageBody>
      <Link href="/bot-settings/instructions" className={`flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-[13.5px] hover:bg-wash ${CARD}`}>
        <span className="font-semibold text-primary">Instructions</span>
        <span aria-hidden className="text-muted">→</span>
      </Link>
      <Link href="/bot-settings/instructions?kind=tone" className={`flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-[13.5px] hover:bg-wash ${CARD}`}>
        <span className="font-semibold text-primary">Tone</span>
        <span aria-hidden className="text-muted">→</span>
      </Link>
      <Link href="/bot-settings/import" className={`flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-[13.5px] hover:bg-wash ${CARD}`}>
        <span className="font-semibold text-primary">Import conversations</span>
        <span aria-hidden className="text-muted">→</span>
      </Link>
    </PageBody>
  </>
))
