import { listInquiries, type InquiryListItem } from '@fa/core/inquiries/list'
import { InquiryList } from '@/components/inquiries/inquiry-list'
import { PageBody, PageHeader } from '@/components/ui/page'
import { ErrorBox } from '@/components/ui/states'
import { staffPage } from '@/lib/panel-page'

/** Reading ten screenshots takes a while (FA-A.37); the action runs under this page's limit. */
export const maxDuration = 120

export default staffPage(async (_props, { userId }) => {
  const now = Date.now()
  const inquiries = await read(userId, now)
  if (inquiries != null) return <InquiryList inquiries={inquiries} now={now} />
  return (
    <>
      <PageHeader crumbs={[['Inquiries']]} label="FjordAnglers Admin" title="Inquiries" />
      <PageBody><ErrorBox>Inquiries could not be loaded. Please reload the page.</ErrorBox></PageBody>
    </>
  )
})

/** Null when anything could not be read: the page says so, it never shows a shorter list. */
async function read(userId: string, now: number): Promise<InquiryListItem[] | null> {
  try {
    return await listInquiries(userId, now)
  } catch (error) {
    console.error('[inquiries] the list could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}
