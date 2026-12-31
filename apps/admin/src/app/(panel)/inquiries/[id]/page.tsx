import { notFound } from 'next/navigation'
import { phoneSmsOption } from '@fa/core/channels/phone-sms'
import { readAfterTripMessage, readReviewMessage } from '@fa/core/inquiries/after-trip'
import { readInquiryCard, type InquiryCard } from '@fa/core/inquiries/card'
import { readDeleteCheck, type DeleteCheck } from '@fa/core/inquiries/delete-inquiry'
import { readTripIncidents, type TripIncident } from '@fa/core/inquiries/incidents'
import { readClientReady, type ClientReady } from '@fa/core/inquiries/client-ready-read'
import { readCardOffer, type CardOfferView } from '@fa/core/offers/card-offer'
import { readClientOffer, type ClientOffer } from '@fa/core/offers/client-offer'
import { readOfferRequests, type CardOfferRequests } from '@fa/core/offers/offer-requests'
import { readCurrentOfferReading, readOfferReading, type OfferReadingView } from '@fa/core/offers/offer-reading'
import { readGuideRequestChoices, type GuideRequestChoices } from '@fa/core/guide-requests/choices'
import { createServiceClient } from '@fa/db/server'
import { InquiryIdSchema } from '@fa/core/inquiries/screen-input'
import { ErrorText } from '@/components/ui/controls'
import { AskGuide } from '@/components/inquiries/ask-guide'
import { CardHeader } from '@/components/inquiries/card-header'
import { CardTabContent, CardTabs } from '@/components/inquiries/card-tabs'
import { ClientOfferSection } from '@/components/inquiries/client-offer'
import { Composer } from '@/components/inquiries/composer'
import { DeleteInquiry } from '@/components/inquiries/delete-inquiry'
import { GuideSees } from '@/components/inquiries/guide-sees'
import { History } from '@/components/inquiries/history'
import { MarkRead } from '@/components/inquiries/mark-read'
import { Offer } from '@/components/inquiries/offer'
import { OfferRequest } from '@/components/inquiries/offer-request'
import { Problems } from '@/components/inquiries/problems'
import { Thread } from '@/components/inquiries/thread'
import { PageBody, PageHeader } from '@/components/ui/page'
import { ErrorBox } from '@/components/ui/states'
import { pickTab } from '@/components/ui/tabs'
import { ownerCaller } from '@/lib/auth'
import { CARD_TABS } from '@/lib/card-tabs'
import { carriedOf, listAddressOf } from '@/lib/inquiry-list'
import type { NoticeView } from '@/lib/offer-notice'
import { readNoticeView } from '@/lib/offer-notice-read'
import { smsOptionOf } from '@/lib/reply-options'
import { sentRequestsOf } from '@/lib/sent-requests'
import { staffPage } from '@/lib/panel-page'
import { readyMessageOf } from '@/lib/search-params'

interface Props {
  params:       Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** Reading an offer file goes on after the answer to its upload, up to two minutes (FA-A.36). */
export const maxDuration = 300

const CLIENT_OFFER_FAILED = 'The client offer file could not be loaded. Please reload the page.'

export default staffPage(async ({ params, searchParams }: Props, { userId }) => {
  const id = InquiryIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const query = await searchParams
  const tab = pickTab(query.tab, CARD_TABS)
  // What only one tab draws is read only for that tab.
  const owner = await ownerCaller() != null
  const [card, offer, sms, choices, ready, clientOffer, requests, afterTrip, problems, deletion] = await Promise.all([
    read(id.data),
    tab === 'offer' ? readOffer(id.data) : null,
    tab === 'conversation' ? smsOptionOf(id.data) : null,
    tab === 'offer' ? readChoices(id.data) : null,
    tab === 'offer' ? readReady(id.data) : null,
    tab === 'offer' || tab === 'conversation' ? readClientFile(id.data, tab === 'offer') : null,
    tab === 'offer' ? readRequests(id.data) : null,
    tab === 'conversation' ? readReadyMessage(id.data, readyMessageOf(query)) : null,
    tab === 'offer' ? readProblems(id.data) : null,
    owner ? readDeletion(id.data) : null,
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
      <CardHeader card={card} now={now} back={back} owner={owner}
        tabs={<CardTabs id={card.id} active={tab} messages={card.thread.length} keep={carriedOf(query)} />} />
      <PageBody>
        <CardTabContent drawn={tab}>
        {tab === 'conversation' && sms != null && (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-6">
              <div className="min-w-0"><Thread inquiryId={card.id} messages={card.thread} now={now} /></div>
              <div className="min-w-0">
                <Composer key={afterTrip == null ? 'reply' : 'after-trip'} inquiryId={card.id} followUps={card.standing} afterTrip={afterTrip === 'failed' ? null : afterTrip} sms={sms} phone={phoneSmsOption(card.phone)} hasEmail={card.email != null} offer={clientOffer?.offer.on === true ? clientOffer.offer.current : null} />
                {afterTrip === 'failed' && <ErrorText>The after-trip message could not be loaded. Please reload the page.</ErrorText>}
                {clientOffer == null && <ErrorText>{CLIENT_OFFER_FAILED}</ErrorText>}
              </div>
            </div>
            <MarkRead inquiryId={card.id} seenThrough={card.seenThrough} />
          </>
        )}
        {tab === 'offer' && (ready === 'failed'
          ? <ErrorBox>What the guide sees could not be loaded. Please reload the page.</ErrorBox>
          : ready != null && <GuideSees ready={ready} choices={choices} />)}
        {tab === 'offer' && (card.phase === 'paid' || card.phase === 'completed') && (problems == null
          ? <ErrorText>The problems on this trip could not be loaded. Please reload the page.</ErrorText>
          : <Problems inquiryId={card.id} incidents={problems} now={now} />)}
        {tab === 'offer' && (offer == null
          ? <ErrorBox>The offer could not be loaded. Please reload the page.</ErrorBox>
          : <>
              <Offer inquiryId={card.id} view={offer} trip={{ anglers: card.partySize, days: daysOf(card.tripLength) }} />
              {requests == null
                ? <ErrorText>The request for an offer could not be loaded. Please reload the page.</ErrorText>
                : <OfferRequest inquiryId={card.id} requests={requests} userId={userId} now={now} />}
              {clientOffer == null
                ? <ErrorText>{CLIENT_OFFER_FAILED}</ErrorText>
                : <ClientOfferSection inquiryId={card.id} {...clientOffer} now={now} />}
              {choices == null
                ? <ErrorText>The guides could not be loaded. Please reload the page.</ErrorText>
                : <AskGuide inquiryId={card.id} choices={choices} requests={sentRequestsOf(card.history, card.requestedDates, now)} now={now} />}
            </>)}
        {tab === 'history' && <History events={card.history} now={now} dates={card.requestedDates} />}
        </CardTabContent>
        {deletion != null && <DeleteInquiry inquiryId={card.id} check={deletion} back={back} />}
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

/** The client's own offer file (FA-A.35), what was read from it (FA-A.36) and telling the guide (FA-M.24); null when it could not be read, and the card says so. */
async function readClientFile(id: string, withFields: boolean): Promise<{ offer: ClientOffer; reading: OfferReadingView | null; notice: NoticeView | null } | null> {
  try {
    const client = createServiceClient()
    const [offer, read, notice] = await Promise.all([
      readClientOffer(client, id),
      withFields ? readCurrentOfferReading(client, id) : null,
      withFields ? readNoticeView(client, id) : null,
    ])
    if (offer == null) return null
    if (!withFields || !offer.on || offer.current == null) return { offer, reading: null, notice: null }
    // Another file became current between the two reads.
    const reading = read?.fileId === offer.current.id ? read.view : await readOfferReading(client, id, offer.current.id)
    return { offer, reading, notice }
  } catch (error) {
    console.error('[inquiries] the client offer could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}

/** The order of an offer (FA-A.42); null when it could not be read, and the card says so. */
async function readRequests(id: string): Promise<CardOfferRequests | null> {
  try {
    return await readOfferRequests(createServiceClient(), id)
  } catch (error) {
    console.error('[inquiries] the request for an offer could not be read:', error instanceof Error ? error.message : 'unknown error')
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

/** Problems on this trip (FA-A.38); null when they could not be read, and the card says so. */
async function readProblems(id: string): Promise<TripIncident[] | null> {
  try {
    return await readTripIncidents(createServiceClient(), { inquiryId: id })
  } catch (error) {
    console.error('[inquiries] the problems could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}

/** For the owner: whether this inquiry may be deleted, and what goes with it (FA-A.38). Null: no button. */
async function readDeletion(id: string): Promise<Omit<DeleteCheck, 'linkId'> | null> {
  try {
    const check = await readDeleteCheck(createServiceClient(), id)
    if (check == null) return null
    const { name, paid, keepsImport, groups } = check
    return { name, paid, keepsImport, groups }
  } catch (error) {
    console.error('[inquiries] what deleting would take could not be read:', error instanceof Error ? error.message : 'unknown error')
    return null
  }
}

/**
 * The ready after-trip message, only for a click that asks for it: from "Opieka" (FA-A.38) while that contact
 * is due, from "Ask for a review" (FA-A.41) also after it was ticked. Null: the box opens empty.
 */
async function readReadyMessage(id: string, asked: ReturnType<typeof readyMessageOf>): Promise<string | null | 'failed'> {
  if (asked == null) return null
  try {
    return await (asked === 'review' ? readReviewMessage : readAfterTripMessage)(createServiceClient(), id)
  } catch (error) {
    console.error('[inquiries] the after-trip message could not be read:', error instanceof Error ? error.message : 'unknown error')
    return 'failed'
  }
}

/** "3 days" → 3; a range ("4–7 days") is not a number of days. */
const daysOf = (length: string | null) => {
  const match = /^(\d+) days?$/.exec(length ?? '')
  return match == null ? null : Number(match[1])
}
