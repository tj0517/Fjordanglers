import Link from 'next/link'
import { notFound } from 'next/navigation'
import { readInquiryCard, type InquiryCard } from '@fa/core/inquiries/card'
import { InquiryIdSchema } from '@fa/core/inquiries/screen-input'
import { ErrorText } from '@/components/guides/ui'
import { CardHeader } from '@/components/inquiries/card-header'
import { History } from '@/components/inquiries/history'
import { MarkRead } from '@/components/inquiries/mark-read'
import { Summary } from '@/components/inquiries/summary'
import { Thread } from '@/components/inquiries/thread'
import { listAddressOf } from '@/lib/inquiry-list'
import { staffPage } from '@/lib/panel-page'

interface Props {
  params:       Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default staffPage(async ({ params, searchParams }: Props) => {
  const id = InquiryIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const card = await read(id.data)
  if (card === null) notFound()
  const now = Date.now()

  return (
    <div className="max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <Link href={listAddressOf(await searchParams)} className="text-sm f-body text-foreground/45 hover:text-foreground">← Inquiries</Link>
      {card === 'failed'
        ? <ErrorText>This inquiry could not be loaded. Please reload the page.</ErrorText>
        : (
          <>
            <CardHeader card={card} now={now} />
            {card.summary != null && <Summary summary={card.summary} />}
            <Thread messages={card.thread} now={now} />
            <History events={card.history} now={now} />
            <MarkRead inquiryId={card.id} seenThrough={card.seenThrough} />
          </>
        )}
    </div>
  )
})

/** Null: there is no such inquiry. 'failed': something could not be read, and the page says so. */
async function read(id: string): Promise<InquiryCard | null | 'failed'> {
  try {
    return await readInquiryCard(id)
  } catch (error) {
    console.error('[inquiries] the card could not be read:', error instanceof Error ? error.message : 'unknown error')
    return 'failed'
  }
}
