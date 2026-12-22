import { listInquiries, type InquiryListItem } from '@fa/core/inquiries/list'
import { ErrorText } from '@/components/ui/controls'
import { InquiryList } from '@/components/inquiries/inquiry-list'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async (_props, { userId }) => {
  const now = Date.now()
  const inquiries = await read(userId, now)
  return (
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-foreground text-3xl font-bold f-display">Inquiries</h1>
      {inquiries == null
        ? <ErrorText>Inquiries could not be loaded. Please reload the page.</ErrorText>
        : <InquiryList inquiries={inquiries} now={now} />}
    </div>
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
