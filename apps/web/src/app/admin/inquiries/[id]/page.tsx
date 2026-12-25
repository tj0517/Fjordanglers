/**
 * /admin/inquiries/[id] — FA inquiry detail.
 *
 * 5 tabs: Overview · Conversation · Brief · Guide · Offer & payment
 * Active tab from URL ?tab=; defaults per inquiry status (defaultTabForStatus).
 */

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createServiceClient } from '@fa/db/server'
import { getInquiryExperience, tripTitleOf } from '@fa/core/inquiries/experience-lookup'
import { headerTripFacts } from '@fa/core/inquiries/header-trip'
import { buildStripeProductName, buildStripeProductDescription } from '@fa/core/ai/draft-deposit-link'
import { linkProductFromEvents } from '@fa/core/stripe/product-details'
import { env } from '@/lib/env'
import { getGuidePhone } from '@/lib/guide-contacts'
import { MessageComposer } from './MessageComposer'
import { getDepositLinkDraft } from '@/actions/messages'
import { NextStepCard } from './NextStepCard'
import type { OfferForPanel } from './NextStepCard'
import { DealCard } from './DealCard'
import { RecordPastPaymentForm } from './RecordPastPaymentForm'
import { RecordPastOfferForm } from './RecordPastOfferForm'
import { RecordPastLossForm } from './RecordPastLossForm'
import { CorrectReceivedDateForm } from './CorrectReceivedDateForm'
import { InternalRows } from './InternalRows'
import { InquiryHeader, type HeaderFacts } from './InquiryHeader'
import { StatusChanger } from './StatusChanger'
import { InternalDealTracker } from './InternalDealTracker'
import { NextActionEditor } from './NextActionEditor'
import { InquiryDetailTabs } from './InquiryDetailTabs'
import { GuideAttachmentTab, type GuideWithCalendar } from './GuideAttachmentTab'
import { TripSetupTab } from './TripSetupTab'
import { ReviewLinkGenerator } from './ReviewLinkGenerator'
import { QualifiedChanger } from './QualifiedChanger'
import type { QualifiedValue } from '@fa/core/inquiries/qualified'
import { RequestedDatesEditor } from './RequestedDatesEditor'
import { DeleteInquiryButton } from './DeleteInquiryButton'
import type { TripDetails } from '@/actions/inquiries'
import { availabilityWindow } from '@fa/db/shared/availability-window'
import { calendarStatusByGuide } from '@fa/db/guides/app-access'
import { busyDaysByGuide } from '@/lib/calendar/connections'
import { listGuideRequestsForInquiry } from '@/lib/guide-requests/requests'
import { listReminderStates } from '@/lib/guide-requests/reminder'
import { depositSetFromOldPrice } from '@fa/core/inquiries/deposit'
import { ExternalOfferToggle } from '../ExternalOfferToggle'
import { EventTimeline } from '@/components/admin/inquiry/EventTimeline'
import { STATUS_LABELS, canonicalStatus, isInquiryStatus, type InquiryStatus } from '@fa/core/inquiries/state'
import { getProfileName } from '@fa/db/queries'
import { ThreadView } from './ThreadView'
import { storedAttachmentsOf } from '@fa/db/shared/message-attachments'
import { clientThreadSubject, isInEmailThread } from '@fa/core/messages/email-thread'
import { SITE_URL } from '@fa/db/shared/site'
import { requireAdminPage } from '@/lib/auth/admin-page'

export const metadata = { title: 'Inquiry Detail — Admin' }

// ─── Helpers ──────────────────────────────────────────────────────────────────

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  if (value == null) return null
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border/40 last:border-0">
      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground flex-shrink-0 f-body min-w-[110px]">
        {label}
      </span>
      <span className="text-sm text-foreground text-right f-body min-w-0 break-words [overflow-wrap:anywhere]">{value}</span>
    </div>
  )
}

/** "3 people"; null when the client has not said (FA-A.37). */
const partyText = (size: number | null) => (size != null && size > 0 ? `${size} ${size === 1 ? 'person' : 'people'}` : null)

/** "v2 · <slug>" — which template the angler saw, on which page (FA-1.60). Null = nothing recorded. */
function pageSourceLabel(version: number | null, slug: string | null): string | null {
  if (version == null && slug == null) return null
  return [version != null ? `v${version}` : null, slug].filter(part => part != null).join(' · ')
}

// ─── Correspondence thread item types ─────────────────────────────────────────

type ThreadItem =
  | { kind: 'angler_inquiry'; body: string; sentAt: string }
  | { kind: 'offer_sent'; totalEur: number; depositEur: number; notes: string | null; sentAt: string }
  | { kind: 'message'; id: string; direction: 'inbound' | 'outbound'; channel: string; counterpart: string; subject: string | null; body: string; draftedBy: string | null; automatic: boolean; files: { path: string; name: string; size: number }[]; sentAt: string }
  | { kind: 'deposit_sent'; depositEur: number; sentAt: string }
  | { kind: 'deposit_paid'; depositEur: number; paidAt: string }

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function AdminInquiryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdminPage()

  const { id } = await params
  const svc     = createServiceClient()

  // ── Fetch inquiry ─────────────────────────────────────────────────────────
  const { data: rawInquiry } = await svc
    .from('inquiries')
    .select('*')
    .eq('id', id)
    .single()

  if (rawInquiry == null) notFound()

  const inquiry = rawInquiry as typeof rawInquiry & {
    offer_total_eur:         number | null
    offer_deposit_eur:       number | null
    offer_notes:             string | null
    offer_sent_at:           string | null
    offer_trip_plan:         string | null
    offer_license_info:      string | null
    offer_license_heading:   string | null
    offer_inclusions:        unknown
    offer_questions:         unknown
    offer_refund_reason:     string | null
    offer_photos:            unknown
    offer_location:          string | null
    offer_what_to_bring:     unknown
    offer_schedule:          unknown
    offer_location_lat:      number | null
    offer_location_lng:      number | null
    offer_location_zoom:     number | null
    offer_location_geojson:  unknown
    offer_options:           unknown
    internal_deal_total_eur: number | null
    internal_commission_eur: number | null
    internal_notes:          string | null
    lost_reason:             string | null
    last_contact_at:         string | null
    next_action:             string | null
    deal_currency:           string | null
    assigned_guide_id:       string | null
    guide_acceptance:        string | null
    guide_decline_reason:    string | null
    external_offer_sent:     boolean
    offer_token:             string | null
    deposit_paid_at:         string | null
  }

  // ── Fetch messages thread ─────────────────────────────────────────────────
  type MessageRow = {
    id:          string
    direction:   'inbound' | 'outbound'
    channel:     string
    counterpart: string
    body:        string
    subject:     string | null
    status:      string
    drafted_by:  string | null
    automatic:   boolean
    media:       unknown
    occurred_at: string
  }
  let threadMessages: MessageRow[] = []
  try {
    const { data, error } = await svc
      .from('messages')
      .select('id, direction, channel, counterpart, body, subject, status, drafted_by, automatic, media, occurred_at')
      .eq('inquiry_id', id)
      .neq('status', 'draft')
      .order('occurred_at', { ascending: true })
    if (!error && data != null) threadMessages = data as MessageRow[]
  } catch {
    // Table not yet migrated — graceful fallback
  }

  // FA-1.05 audit: 7 rows where the record was typed in after the angler's first
  // message — created_at reads later than the conversation actually started.
  const receivedDateGapDetected = threadMessages.length > 0
    && new Date(threadMessages[0].occurred_at).getTime() < new Date(rawInquiry.created_at).getTime()

  // Latest agent draft for the composer — pre-filled only when body contains the active link URL (FA-1.30 Fix 5)
  let latestAnglerDraft: { id: string; body: string } | null = null
  try {
    latestAnglerDraft = await getDepositLinkDraft(id, rawInquiry.deposit_payment_link_url ?? null)
  } catch {
    // graceful fallback
  }

  // ── Fetch inquiry events ──────────────────────────────────────────────────
  let inquiryEvents: Array<{
    id:          string
    type:        string
    actor_kind:  string
    actor_id:    string | null
    occurred_at: string
    payload:     Record<string, unknown>
  }> = []
  try {
    const { data: evtRows } = await svc
      .from('inquiry_events')
      .select('id, type, actor_kind, actor_id, occurred_at, payload')
      .eq('inquiry_id', id)
      .order('occurred_at', { ascending: true })
    if (evtRows != null) inquiryEvents = evtRows as typeof inquiryEvents
  } catch {
    // graceful fallback
  }

  const experience = await getInquiryExperience({
    experience_page_id: inquiry.experience_page_id,
    trip_id:            inquiry.trip_id,
  })
  const tripTitle: string | null = experience?.name ?? null
  const tripLocationCountry: string | null = experience?.country ?? null

  // ── Fetch assigned guide ──────────────────────────────────────────────────
  const { data: guide } = inquiry.assigned_guide_id != null
    ? await svc.from('guides').select('full_name, invite_email').eq('id', inquiry.assigned_guide_id).single()
    : { data: null }

  // ── FA-M.05: guide requests for the timeline (no token, no hash) ─────────
  const guideRequests = await listGuideRequestsForInquiry(svc, inquiry.id)
  // FA-M.06: "guide hasn't opened" / reminded / link expired, computed now for the latest request
  const reminder = (await listReminderStates(svc, { inquiryId: inquiry.id }))[inquiry.id] ?? null

  // ── Fetch active guides with blocked dates ────────────────────────────────
  let countryGuides: GuideWithCalendar[] = []
  try {
    const { from: today, to: yearAhead } = availabilityWindow()
    const { data: guideRows } = await svc
      .from('guides')
      .select('id, full_name, avatar_url, country')
      .eq('status', 'active')
      .order('full_name')

    const guideIds = (guideRows ?? []).map(g => g.id)

    if (guideIds.length > 0) {
      // FA-M.09: busy days carry their source (manual / calendar), plus each guide's calendar status.
      const [busyByGuide, calendarByGuide] = await Promise.all([
        busyDaysByGuide(svc, guideIds, today, yearAhead),
        calendarStatusByGuide(guideIds),
      ])

      countryGuides = (guideRows ?? []).map(g => {
        const busy = busyByGuide.get(g.id) ?? []
        return {
          id:           g.id,
          full_name:    g.full_name ?? '',
          avatar_url:   g.avatar_url ?? null,
          country:      g.country ?? null,
          blockedDates: busy.map(d => d.date),
          calendarDates: busy.filter(d => d.sources.includes('calendar')).map(d => d.date),
          manualDates:  busy.filter(d => d.sources.includes('manual')).map(d => d.date),
          calendar:     calendarByGuide.get(g.id) ?? null,
        }
      })
    }
  } catch {
    // Non-fatal — guide attachment tab will show empty state
  }

  // ── Fetch review link ─────────────────────────────────────────────────────
  let existingReview: { token: string; submitted_at: string | null } | null = null
  try {
    const { data: reviewRow } = await svc
      .from('reviews')
      .select('token, submitted_at')
      .eq('inquiry_id', id)
      .maybeSingle()
    if (reviewRow != null) existingReview = reviewRow as { token: string; submitted_at: string | null }
  } catch {
    // Table not yet created
  }

  // ── Fetch trip brief ──────────────────────────────────────────────────────
  let tripDetails: TripDetails | null = null
  try {
    const { data: tdData } = await svc
      .from('inquiry_trip_details')
      .select('confirmed_date,confirmed_party_size,price_range,date_flexibility,target_species,accommodation,guide_notes,licence_buyer,licence_note,guide_final_dates,guide_options')
      .eq('inquiry_id', id)
      .maybeSingle()
    if (tdData != null) tripDetails = tdData as unknown as TripDetails
  } catch {
    // Table not yet migrated
  }

  // The subject every further mail to the client goes out under (FA-7.19); null before the first one.
  const threadSubject = clientThreadSubject(
    inquiry.email_thread_subject,
    threadMessages.filter(m => m.channel === 'email' && m.counterpart === 'angler' && isInEmailThread(m.status)).map(m => m.subject),
  ).subject

  // ── Fetch offer + panel data ──────────────────────────────────────────────
  let panelOffer: OfferForPanel | null = null
  let latestInboundMsgId:     string | null = null
  let latestOutboundAnglerId: string | null = null
  let latestOutboundGuideId:  string | null = null
  let guideNotifiedPaid = false

  try {
    const { data: offerRow } = await svc
      .from('offers')
      .select('id, status, source_message_id')
      .eq('inquiry_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (offerRow != null) {
      const { data: opts } = await svc
        .from('offer_options')
        .select('id, label, price_cents, currency, is_accepted')
        .eq('offer_id', offerRow.id)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
      panelOffer = {
        id:                offerRow.id,
        status:            offerRow.status,
        source_message_id: offerRow.source_message_id,
        options:           (opts ?? []).map(o => ({
          id:          o.id,
          label:       o.label,
          price_cents: o.price_cents,
          currency:    o.currency,
          is_accepted: o.is_accepted ?? false,
        })),
      }
    }

    const inbound = threadMessages.filter(m => m.direction === 'inbound')
    latestInboundMsgId = inbound.length > 0 ? inbound[inbound.length - 1].id : null

    const outboundAngler = threadMessages.filter(m => m.direction === 'outbound' && m.counterpart === 'angler')
    latestOutboundAnglerId = outboundAngler.length > 0 ? outboundAngler[outboundAngler.length - 1].id : null

    const outboundGuide = threadMessages.filter(m => m.direction === 'outbound' && m.counterpart === 'guide')
    latestOutboundGuideId = outboundGuide.length > 0 ? outboundGuide[outboundGuide.length - 1].id : null

    const { data: notifyEvt } = await svc
      .from('inquiry_events')
      .select('id')
      .eq('inquiry_id', id)
      .eq('type', 'guide.notified_paid')
      .maybeSingle()
    guideNotifiedPaid = notifyEvt != null
  } catch {
    // Non-fatal
  }

  // ── WA composer props ─────────────────────────────────────────────────────
  const anglerHasPhone = Boolean(
    (inquiry as typeof inquiry & { angler_phone?: string | null }).angler_phone,
  )
  let guideHasPhone   = false
  let waLastInboundAt: string | null = null

  try {
    if (inquiry.assigned_guide_id != null) {
      guideHasPhone = Boolean(await getGuidePhone(inquiry.assigned_guide_id))
    }
    const waInbounds = threadMessages.filter(
      m => m.channel === 'whatsapp' && m.direction === 'inbound',
    )
    if (waInbounds.length > 0) {
      waLastInboundAt = waInbounds[waInbounds.length - 1].occurred_at
    }
  } catch {
    // Non-fatal
  }

  const igEnabled = Boolean(env.INSTAGRAM_ACCESS_TOKEN)
  // FA-1.32: AI draft button exists only when the key is set — computed here, passed as a boolean.
  const aiEnabled = Boolean(env.ANTHROPIC_API_KEY)
  const anglerFirstName = inquiry.angler_name.trim().split(/\s+/)[0] || inquiry.angler_name
  const guideFirstName  = guide?.full_name != null && guide.full_name.trim() !== ''
    ? guide.full_name.trim().split(/\s+/)[0]
    : null

  const requestedDates = inquiry.requested_dates as string[] | null

  // FA-1.74: the accepted option's price was edited after the deposit amount was saved
  const panelAccepted = panelOffer?.options.find(o => o.is_accepted) ?? null
  const depositFromOldPrice = panelAccepted != null && depositSetFromOldPrice(inquiryEvents, panelAccepted)

  // ── Build correspondence thread ───────────────────────────────────────────
  const thread: ThreadItem[] = []

  if (inquiry.message != null && inquiry.message.trim() !== '') {
    thread.push({ kind: 'angler_inquiry', body: inquiry.message, sentAt: inquiry.created_at })
  }

  for (const msg of threadMessages) {
    thread.push({
      kind:        'message',
      id:          msg.id,
      direction:   msg.direction,
      channel:     msg.channel,
      counterpart: msg.counterpart,
      subject:     msg.subject,
      body:        msg.body,
      draftedBy:   msg.drafted_by,
      automatic:   msg.automatic,
      files:       storedAttachmentsOf(msg.media).map(f => ({ path: f.path, name: f.name, size: f.size })),
      sentAt:      msg.occurred_at,
    })
  }

  if (inquiry.offer_sent_at != null && inquiry.offer_total_eur != null && inquiry.offer_deposit_eur != null) {
    thread.push({
      kind:       'offer_sent',
      totalEur:   inquiry.offer_total_eur,
      depositEur: inquiry.offer_deposit_eur,
      notes:      inquiry.offer_notes,
      sentAt:     inquiry.offer_sent_at,
    })
  }

  if (inquiry.deposit_stripe_session_id != null && inquiry.deposit_paid_at == null) {
    thread.push({ kind: 'deposit_sent', depositEur: inquiry.deposit_amount ?? 0, sentAt: inquiry.updated_at ?? inquiry.created_at })
  }

  if (inquiry.deposit_paid_at != null) {
    thread.push({ kind: 'deposit_paid', depositEur: inquiry.deposit_amount ?? 0, paidAt: inquiry.deposit_paid_at })
  }

  thread.sort((a, b) => {
    const ta = 'sentAt' in a ? a.sentAt : a.paidAt
    const tb = 'sentAt' in b ? b.sentAt : b.paidAt
    return new Date(ta).getTime() - new Date(tb).getTime()
  })

  // ── Status badge ──────────────────────────────────────────────────────────
  // A row that still holds the retired `handed_over` shows and behaves as paid (FA-A.20).
  const status = canonicalStatus(inquiry.status)
  const safeStatus: InquiryStatus = isInquiryStatus(status) ? status : 'new'

  const handover = inquiry.handed_over_at != null
    ? {
        at: inquiry.handed_over_at,
        by: inquiry.handed_over_by != null ? await getProfileName(svc, inquiry.handed_over_by) : null,
      }
    : null

  // ── Tab: Overview ─────────────────────────────────────────────────────────
  const overviewContent = (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
      {/* Left: contact info — min-w-0 so long unbroken values cannot widen the column (FA-1.33) */}
      <div className="flex flex-col gap-4 min-w-0">

        {/* Angler */}
        <div className="rounded-xl overflow-hidden border border-border bg-card">
          <div className="px-5 py-3 border-b border-border bg-muted/30">
            <h2 className="text-sm font-bold f-display text-foreground">Angler</h2>
          </div>
          <div className="px-5 pb-2">
            <Row label="Name"    value={inquiry.angler_name} />
            <Row label="Email"   value={inquiry.angler_email} />
            <Row label="Phone"   value={(inquiry as typeof inquiry & { angler_phone?: string | null }).angler_phone ?? null} />
            <Row label="Country" value={inquiry.angler_country} />
          </div>
        </div>

        {/* Booking request */}
        <div className="rounded-xl overflow-hidden border border-border bg-card">
          <div className="px-5 py-3 border-b border-border bg-muted/30">
            <h2 className="text-sm font-bold f-display text-foreground">Booking Request</h2>
          </div>
          <div className="px-5 pb-2">
            <Row label="Trip"        value={tripTitle ?? '—'} />
            <Row label="Guide"       value={guide?.full_name ?? '—'} />
            <Row label="Guide email" value={guide?.invite_email ?? '—'} />
            <RequestedDatesEditor
              inquiryId={inquiry.id}
              initialDates={requestedDates ?? []}
            />
            <Row label="Party size" value={partyText(inquiry.party_size)} />
            {inquiry.selected_option != null && (
              <Row label="Option" value={inquiry.selected_option} />
            )}
            {/* FA-1.60 — template seen and page sent from; absent for older and non-page inquiries. */}
            <Row label="Page" value={pageSourceLabel(inquiry.page_version, inquiry.page_slug)} />
          </div>
        </div>

        {/* Internal deal summary */}
        {inquiry.internal_deal_total_eur != null && (
          <div className="px-4 py-3 rounded-xl border border-accent/20 bg-accent/5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] f-body mb-1.5 text-muted-foreground">Internal deal</p>
            <div className="flex flex-wrap gap-x-6 gap-y-0.5">
              <span className="text-xs f-body text-foreground">
                Total: <strong>{inquiry.deal_currency === 'USD' ? '$' : '€'}{Number(inquiry.internal_deal_total_eur).toFixed(2)}</strong>
              </span>
              {inquiry.internal_commission_eur != null && (
                <span className="text-xs f-body text-foreground">
                  Commission: <strong className="text-accent">{inquiry.deal_currency === 'USD' ? '$' : '€'}{Number(inquiry.internal_commission_eur).toFixed(2)}</strong>
                  {' '}<span className="text-muted-foreground">
                    ({((Number(inquiry.internal_commission_eur) / Number(inquiry.internal_deal_total_eur)) * 100).toFixed(1)}%)
                  </span>
                </span>
              )}
            </div>
            {inquiry.internal_notes != null && inquiry.internal_notes.trim() !== '' && (
              <p className="text-[11px] f-body italic mt-1.5 text-muted-foreground">
                {inquiry.internal_notes}
              </p>
            )}
          </div>
        )}

        {/* Lost reason */}
        {inquiry.status === 'lost' && inquiry.lost_reason != null && inquiry.lost_reason.trim() !== '' && (
          <div className="px-4 py-3 rounded-xl border border-destructive/20 bg-destructive/5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] f-body mb-1 text-destructive/70">Lost reason</p>
            <p className="text-sm f-body text-foreground">{inquiry.lost_reason}</p>
          </div>
        )}

        {/* Event timeline */}
        <div className="rounded-xl overflow-hidden border border-border bg-card">
          <div className="px-5 py-3 border-b border-border bg-muted/30">
            <h2 className="text-sm font-bold f-display text-foreground">Event timeline</h2>
          </div>
          <div className="px-5 py-4">
            <EventTimeline events={inquiryEvents} />
          </div>
        </div>

        {/* Metadata */}
        <div className="px-4 py-3 rounded-xl border border-border/50 bg-muted/20 space-y-1.5">
          <p className="text-[10px] f-body text-muted-foreground break-words [overflow-wrap:anywhere]">
            ID: {inquiry.id} · Submitted: {new Date(inquiry.created_at).toLocaleString('en-GB')}
          </p>
          <CorrectReceivedDateForm inquiryId={inquiry.id} show={receivedDateGapDetected} />
        </div>
      </div>

      {/* Right: actions sidebar */}
      <div className="lg:sticky lg:top-6 space-y-3 min-w-0">
        <StatusChanger inquiryId={inquiry.id} currentStatus={status} postponedFrom={inquiry.postponed_from} />

        <RecordPastLossForm
          inquiryId={inquiry.id}
          currentStatus={inquiry.status}
          depositPaidAt={inquiry.deposit_paid_at}
        />

        <QualifiedChanger
          inquiryId={inquiry.id}
          currentValue={(inquiry as unknown as { qualified: QualifiedValue }).qualified ?? 'unknown'}
          setBy={(inquiry as unknown as { qualified_set_by: string | null }).qualified_set_by ?? null}
        />

        <NextActionEditor inquiryId={inquiry.id} initialValue={inquiry.next_action} />

        <div className="pt-2 border-t border-border/40">
          <DeleteInquiryButton inquiryId={inquiry.id} anglerName={inquiry.angler_name} />
        </div>
      </div>
    </div>
  )

  // ── Tab: Conversation ─────────────────────────────────────────────────────
  const conversationContent = (
    <div className="flex flex-col gap-4">
      {/* Correspondence thread — full width, client component handles expand/collapse */}
      {thread.length > 0 && (
        <div className="rounded-xl overflow-hidden border border-border bg-card">
          <div className="px-5 py-3 border-b border-border bg-muted/30">
            <h2 className="text-sm font-bold f-display text-foreground">Correspondence</h2>
          </div>
          <div className="px-5 py-4">
            <ThreadView thread={thread} anglerName={inquiry.angler_name} inquiryId={inquiry.id} />
          </div>
        </div>
      )}

      {/* Message composer — full width */}
      <div className="rounded-xl overflow-hidden border border-border bg-card">
        <div className="px-5 py-3 border-b border-border">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] f-body text-muted-foreground">Anytime</p>
          <p className="text-sm font-bold f-body mt-0.5 text-foreground">Send message</p>
        </div>
        <div className="px-5 py-4">
          <MessageComposer
            key={latestAnglerDraft?.id ?? 'no-draft'}
            inquiryId={inquiry.id}
            guideAssigned={inquiry.assigned_guide_id != null}
            anglerHasPhone={anglerHasPhone}
            guideHasPhone={guideHasPhone}
            waLastInboundAt={waLastInboundAt}
            igEnabled={igEnabled}
            initialDraftId={latestAnglerDraft?.id ?? null}
            initialDraftText={latestAnglerDraft?.body ?? null}
            aiEnabled={aiEnabled}
            anglerFirstName={anglerFirstName}
            guideFirstName={guideFirstName}
            threadSubject={threadSubject}
          />
        </div>
      </div>
    </div>
  )


  // ── Tab: Brief ────────────────────────────────────────────────────────────
  const briefContent = (
    <div className="flex flex-col gap-4">
      <TripSetupTab
        inquiryId={inquiry.id}
        anglerName={inquiry.angler_name}
        requestedDates={requestedDates ?? []}
        partySize={inquiry.party_size ?? 1}
        experienceTitle={tripTitle}
        anglerMessage={inquiry.message ?? null}
        initialDetails={tripDetails}
      />
    </div>
  )

  // ── Tab: Guide ────────────────────────────────────────────────────────────
  const guideContent = (
    <GuideAttachmentTab
      inquiryId={inquiry.id}
      currentAssignedGuideId={inquiry.assigned_guide_id ?? null}
      guides={countryGuides}
      requestedDates={requestedDates ?? []}
      tripCountry={tripLocationCountry}
      guideAcceptance={inquiry.guide_acceptance ?? null}
      guideDeclineReason={inquiry.guide_decline_reason ?? null}
      externalOfferSent={inquiry.external_offer_sent ?? false}
      requests={guideRequests}
      reminder={reminder}
    />
  )

  // ── FA-1.29: extract active link event for D2 warning ───────────────────
  // Find the latest payment.link_sent event whose payload.link_id matches the stored link id
  const activeLinkId = (inquiry as typeof inquiry & { deposit_payment_link_id?: string | null }).deposit_payment_link_id ?? null
  const activeLinkUrl = (inquiry as typeof inquiry & { deposit_payment_link_url?: string | null }).deposit_payment_link_url ?? null
  let activeLinkAmountCents: number | null = null
  let activeLinkCurrency:    string | null = null
  let activeLinkSentAt:      string | null = null
  if (activeLinkId != null) {
    const linkEvt = [...inquiryEvents]
      .reverse()
      .find(e => e.type === 'payment.link_sent' && (e.payload as { link_id?: string }).link_id === activeLinkId)
    if (linkEvt != null) {
      const p = linkEvt.payload as { amount_cents?: number; currency?: string }
      activeLinkAmountCents = p.amount_cents ?? null
      activeLinkCurrency    = p.currency    ?? null
      activeLinkSentAt      = linkEvt.occurred_at
    }
  }
  // FA-1.77: what the angler sees on the payment page — recorded name/description of the
  // active link (null for links created before FA-1.77), and today's pattern for a new one.
  const activeLinkProduct = activeLinkId != null ? linkProductFromEvents(inquiryEvents, activeLinkId).details : null
  const productDefaults = {
    name:        buildStripeProductName(tripTitleOf(experience), requestedDates ?? [], inquiry.party_size ?? 1),
    description: buildStripeProductDescription(),
  }

  // ── Tab: Offer & payment (FA-1.32 mockup: Next step | Deal + Internal) ──
  const isPaidStage = ['paid', 'completed'].includes(safeStatus)
  const dealTrackerSummary = inquiry.internal_commission_eur != null
    ? `${Number(inquiry.internal_commission_eur).toFixed(0)} ${inquiry.deal_currency ?? 'EUR'}`
    : inquiry.internal_deal_total_eur != null
      ? `${Number(inquiry.internal_deal_total_eur).toFixed(0)} ${inquiry.deal_currency ?? 'EUR'} total`
      : 'empty'
  const reviewEnabled = isPaidStage || existingReview != null
  const reviewSummary = existingReview?.submitted_at != null
    ? 'received'
    : existingReview != null
      ? 'created'
      : reviewEnabled ? 'generate' : 'after the trip'

  const offerContent = (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-5 items-start">
      <NextStepCard
        inquiryId={inquiry.id}
        inquiryStatus={status}
        offer={panelOffer}
        latestInboundMsgId={latestInboundMsgId}
        latestOutboundAnglerId={latestOutboundAnglerId}
        latestOutboundGuideId={latestOutboundGuideId}
        guideId={inquiry.assigned_guide_id ?? null}
        depositAmountCents={inquiry.deposit_amount_cents ?? null}
        depositCurrency={inquiry.deposit_currency ?? null}
        depositPaymentLinkId={activeLinkId}
        depositPaymentLinkUrl={activeLinkUrl}
        depositPaymentLinkAmountCents={activeLinkAmountCents}
        depositPaymentLinkCurrency={activeLinkCurrency}
        depositPaymentLinkProduct={activeLinkProduct}
        productDefaults={productDefaults}
        guideNotifiedPaid={guideNotifiedPaid}
        handedOver={handover != null}
        anglerFirstName={anglerFirstName}
        guideName={guide?.full_name ?? null}
        depositPaidAt={inquiry.deposit_paid_at}
        hasDepositDraft={latestAnglerDraft != null}
        depositFromOldPrice={depositFromOldPrice}
      />

      <aside className="flex flex-col gap-5 lg:col-start-2">
        <DealCard
          offer={panelOffer}
          depositAmountCents={inquiry.deposit_amount_cents ?? null}
          depositCurrency={inquiry.deposit_currency ?? null}
          depositPaidAt={inquiry.deposit_paid_at}
        />
        <RecordPastOfferForm inquiryId={inquiry.id} offerSentAt={inquiry.offer_sent_at} />
        <RecordPastPaymentForm inquiryId={inquiry.id} depositPaidAt={inquiry.deposit_paid_at} />
        <InternalRows
          dealTrackerSummary={dealTrackerSummary}
          dealTracker={
            <InternalDealTracker
              inquiryId={inquiry.id}
              initialTotal={inquiry.internal_deal_total_eur}
              initialCommission={inquiry.internal_commission_eur}
              initialNotes={inquiry.internal_notes}
              initialCurrency={(inquiry.deal_currency ?? 'EUR') as 'EUR' | 'USD'}
            />
          }
          externalOffer={
            <ExternalOfferToggle
              inquiryId={inquiry.id}
              initial={inquiry.external_offer_sent ?? false}
            />
          }
          reviewSummary={reviewSummary}
          reviewEnabled={reviewEnabled}
          reviewLink={
            <ReviewLinkGenerator
              inquiryId={inquiry.id}
              existingToken={existingReview?.token ?? null}
              existingBaseUrl={process.env.NEXT_PUBLIC_APP_URL ?? SITE_URL}
              submittedAt={existingReview?.submitted_at ?? null}
            />
          }
        />
      </aside>
    </div>
  )

  // ── Header: status line + facts (FA-1.32) ─────────────────────────────────
  const angler_phone = (inquiry as typeof inquiry & { angler_phone?: string | null }).angler_phone ?? null

  let statusLine: { label: string; at: string } | null = { label: 'Received', at: inquiry.created_at }
  if (inquiry.deposit_paid_at != null) {
    statusLine = { label: 'Paid', at: inquiry.deposit_paid_at }
  } else if (safeStatus === 'awaiting_payment' && activeLinkSentAt != null) {
    statusLine = { label: 'Link created', at: activeLinkSentAt }
  } else if (safeStatus === 'offer_presented') {
    const presentedEvt = [...inquiryEvents].reverse().find(e => e.type === 'offer.presented')
    const at = presentedEvt?.occurred_at ?? inquiry.offer_sent_at
    if (at != null) statusLine = { label: 'Offer sent', at }
  }

  // Design pass 2: an inquiry with no offer shows its option + page and its own trip_country.
  const headerTrip = headerTripFacts(experience, inquiry)
  const facts: HeaderFacts = {
    trip:    headerTrip.trip,
    country: headerTrip.country,
    group:   partyText(inquiry.party_size),
    // Date parsing deliberately unchanged (deferred row from FA-1.30) — renders whatever today's value renders.
    dates:   requestedDates != null && requestedDates.length > 0
      ? new Date(requestedDates[0] + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
        + (requestedDates.length > 1 ? ` +${requestedDates.length - 1}` : '')
      : null,
    guide:   guide?.full_name ?? null,
    commission: inquiry.internal_commission_eur != null
      ? `${inquiry.deal_currency === 'USD' ? '$' : '€'}${Number(inquiry.internal_commission_eur).toFixed(0)}`
      : null,
  }

  const conversationCount = thread.filter(t => t.kind === 'message' || t.kind === 'angler_inquiry').length

  return (
    <div className="px-6 lg:px-10 py-8 lg:py-10 max-w-[1200px]">

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <Link href="/admin" className="text-xs f-body text-muted-foreground hover:text-foreground transition-colors">Admin</Link>
        <span className="text-muted-foreground/50">›</span>
        <Link href="/admin/inquiries" className="text-xs f-body text-muted-foreground hover:text-foreground transition-colors">Inquiries</Link>
        <span className="text-muted-foreground/50">›</span>
        <span className="text-xs f-body font-semibold text-accent">{inquiry.angler_name}</span>
      </div>

      {/* Header — name + contact, status, facts grid, stage bar */}
      <div className="mb-5">
        <InquiryHeader
          name={inquiry.angler_name}
          email={inquiry.angler_email}
          phone={angler_phone}
          status={safeStatus}
          statusLine={statusLine}
          handover={handover}
          facts={facts}
        />
      </div>

      {/* Tabbed layout */}
      <InquiryDetailTabs
        status={safeStatus}
        overviewContent={overviewContent}
        conversationContent={conversationContent}
        briefContent={briefContent}
        guideContent={guideContent}
        offerContent={offerContent}
        conversationCount={conversationCount}
      />

    </div>
  )
}
