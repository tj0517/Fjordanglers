import { notFound } from 'next/navigation'
import { readInquiryCard, type InquiryCard } from '@fa/core/inquiries/card'
import { readClientReady, type ClientReady } from '@fa/core/inquiries/client-ready-read'
import { readCardOffer, type CardOfferView } from '@fa/core/offers/card-offer'
import { readGuideRequestChoices, type GuideRequestChoices } from '@fa/core/guide-requests/choices'
import { createServiceClient } from '@fa/db/server'
import { InquiryIdSchema } from '@fa/core/inquiries/screen-input'
import { ErrorText } from '@/components/ui/controls'
import { AskGuide } from '@/components/inquiries/ask-guide'
import { CardHeader } from '@/components/inquiries/card-header'
import { CARD_TABS, CardTabs } from '@/components/inquiries/card-tabs'
import { Composer } from '@/components/inquiries/composer'
import { GuideSees } from '@/components/inquiries/guide-sees'
import { History } from '@/components/inquiries/history'
import { MarkRead } from '@/components/inquiries/mark-read'
import { Offer } from '@/components/inquiries/offer'
import { Thread } from '@/components/inquiries/thread'
import { PageBody, PageHeader } from '@/components/ui/page'
import { ErrorBox } from '@/components/ui/states'
import { pickTab } from '@/components/ui/tabs'
import { carriedOf, listAddressOf } from '@/lib/inquiry-list'
import { smsOptionOf } from '@/lib/reply-options'
import { staffPage } from '@/lib/panel-page'

interface Props {
  params:       Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default staffPage(async ({ params, searchParams }: Props) => {
  const id = InquiryIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const query = await searchParams
  const tab = pickTab(query.tab, CARD_TABS)
  // What only one tab draws is read only for that tab.
  const [card, offer, sms, choices, ready] = await Promise.all([
    read(id.data),
    tab === 'offer' ? readOffer(id.data) : null,
    tab === 'conversation' ? smsOptionOf(id.data) : null,
    tab === 'offer' ? readChoices(id.data) : null,
    tab === 'offer' ? readReady(id.data) : null,
  ])
  if (card === null) notFound()
  const back = listAddressOf(query)

  if (card === 'failed') {
    return (
      <>
        <PageHeader crumbs={[['Inquiries', back], ['Inquiry']]} label="Inquiry" title="Inquiry" />
        <PageBody><ErrorBox>This inquiry could not be loaded. Please reload the page.</ErrorBox></PageBody>
      </>
    )
  }

  const now = Date.now()
  return (
    <>
      <CardHeader card={card} now={now} back={back}
        tabs={<CardTabs id={card.id} active={tab} messages={card.thread.length} keep={carriedOf(query)} />} />
      <PageBody>
        {tab === 'conversation' && sms != null && (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-6">
              <div className="min-w-0"><Thread messages={card.thread} now={now} /></div>
              <Composer inquiryId={card.id} sms={sms} />
            </div>
            <MarkRead inquiryId={card.id} seenThrough={card.seenThrough} />
          </>
        )}
        {tab === 'offer' && (ready === 'failed'
          ? <ErrorBox>What the guide sees could not be loaded. Please reload the page.</ErrorBox>
          : ready != null && <GuideSees ready={ready} choices={choices} />)}
        {tab === 'offer' && (offer == null
          ? <ErrorBox>The offer could not be loaded. Please reload the page.</ErrorBox>
          : <>
              <Offer inquiryId={card.id} view={offer} trip={{ anglers: card.partySize, days: daysOf(card.tripLength) }} />
              {choices == null
                ? <ErrorText>The guides could not be loaded. Please reload the page.</ErrorText>
                : <AskGuide inquiryId={card.id} choices={choices} />}
            </>)}
        {tab === 'history' && <History events={card.history} now={now} dates={card.requestedDates} />}
      </PageBody>
    </>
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

/** The offer of the card (FA-A.26); null when it could not be read, and the card says so. */
async function readOffer(id: string): Promise<CardOfferView | null> {
  try {
    return await readCardOffer(id)
  } catch (error) {
    console.error('[inquiries] the offer could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}

/** What "Ask guide" offers (FA-A.27); null when it could not be read, and the card says so. */
async function readChoices(id: string): Promise<GuideRequestChoices | null> {
  try {
    return await readGuideRequestChoices(createServiceClient(), id)
  } catch (error) {
    console.error('[inquiries] the guides could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}

/** What the guide sees (FA-A.34); null for a client this is not about, and the card has no such section. */
async function readReady(id: string): Promise<ClientReady | null | 'failed'> {
  try {
    return await readClientReady(id)
  } catch (error) {
    console.error('[inquiries] what the guide sees could not be read:', error instanceof Error ? error.message : 'unknown error')
    return 'failed'
  }
}

/** "3 days" → 3; a range ("4–7 days") is not a number of days. */
const daysOf = (length: string | null) => {
  const match = /^(\d+) days?$/.exec(length ?? '')
  return match == null ? null : Number(match[1])
}
