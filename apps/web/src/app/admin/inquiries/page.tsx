/**
 * /admin/inquiries — server component: fetches all data once, delegates
 * all filtering/tabs/search to InquiriesClient (client-side, instant).
 */

import { Suspense } from 'react'
import { createServiceClient } from '@fa/db/server'
import { canonicalStatus } from '@fa/core/inquiries/state'
import { getInquiryExperiences } from '@fa/core/inquiries/experience-lookup'
import { listReminderStates } from '@/lib/guide-requests/reminder'
import { InquiriesClient } from './InquiriesClient'
import type { InquiryRow } from './InquiriesClient'
import { requireAdminPage } from '@/lib/auth/admin-page'

export const metadata = {
  title: 'Inquiries — Admin',
}

export default async function AdminInquiriesPage() {
  await requireAdminPage()

  const svc = createServiceClient()

  // ── Fetch all inquiries ─────────────────────────────────────────────────────
  const { data: rawAll } = await svc
    .from('inquiries')
    .select('id, status, angler_name, angler_email, angler_phone, requested_dates, party_size, created_at, trip_id, experience_page_id, internal_commission_eur, deal_currency, lost_reason, last_contact_at, next_action, assigned_guide_id, guide_acceptance, guide_decline_reason, external_offer_sent, offer_sent_at, source, qualified, trip_country, handed_over_at')
    .order('created_at', { ascending: false })

  const allRows: InquiryRow[] = (rawAll ?? []).map(row => ({ ...row, status: canonicalStatus(row.status) }))

  // ── Trip titles + slugs + countries ──────────────────────────────────────────
  // One lookup for the whole list. The maps are keyed by INQUIRY id, because an
  // inquiry reaches its experience_pages row via experience_page_id or trip_id.
  // Inquiries that resolve to nothing are absent; the client renders '—' for them.
  const experiences = await getInquiryExperiences(allRows)
  const tripMap:    Record<string, string> = {}
  const slugMap:    Record<string, string> = {}
  const countryMap: Record<string, string> = {}
  for (const [inquiryId, exp] of experiences) {
    tripMap[inquiryId]    = exp.name
    slugMap[inquiryId]    = exp.slug
    countryMap[inquiryId] = exp.country
  }

  // ── Guide names ─────────────────────────────────────────────────────────────
  const guideIds = [...new Set(allRows.map(r => r.assigned_guide_id).filter(Boolean))] as string[]
  const { data: guidesData } = guideIds.length > 0
    ? await svc.from('guides').select('id, full_name').in('id', guideIds)
    : { data: [] as Array<{ id: string; full_name: string }> }
  const guideMap = Object.fromEntries(
    ((guidesData ?? []) as Array<{ id: string; full_name: string }>).map(g => [g.id, g.full_name])
  )

  // ── Offer status ────────────────────────────────────────────────────────────
  const assignedInquiryIds = allRows.filter(r => r.assigned_guide_id != null).map(r => r.id)
  const { data: tripDetailsData } = assignedInquiryIds.length > 0
    ? await svc
        .from('inquiry_trip_details')
        .select('inquiry_id, guide_options')
        .in('inquiry_id', assignedInquiryIds)
    : { data: [] as Array<{ inquiry_id: string; guide_options: unknown }> }
  const offerSentIds = ((tripDetailsData ?? []) as Array<{ inquiry_id: string; guide_options: unknown }>)
    .filter(d => Array.isArray(d.guide_options) && (d.guide_options as unknown[]).length > 0)
    .map(d => d.inquiry_id)

  // ── FA-M.06: "guide hasn't opened" / reminded / link expired, computed now ──
  const reminderMap = await listReminderStates(svc)

  return (
    <Suspense>
      <InquiriesClient
        allRows={allRows}
        tripMap={tripMap}
        slugMap={slugMap}
        countryMap={countryMap}
        guideMap={guideMap}
        offerSentIds={offerSentIds}
        reminderMap={reminderMap}
      />
    </Suspense>
  )
}
