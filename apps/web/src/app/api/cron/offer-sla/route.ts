/**
 * GET /api/cron/offer-sla
 *
 * Vercel Cron: "0 5 * * *" — 07:00 Europe/Warsaw (CEST summer) / 06:00 CET winter.
 * NOTE: Vercel cron schedules run in UTC and have no DST awareness. "0 5 * * *"
 * fires at 05:00 UTC year-round — that's 07:00 CEST (summer) and 06:00 CET (winter).
 *
 * Queries inquiries that have exceeded the 48 h offer SLA (no offer sent, active status).
 * If OWNER_EMAIL is set and the list is non-empty, sends a digest email.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createElement } from 'react'
import { render } from '@react-email/components'
import { createServiceClient } from '@fa/db/server'
import { env } from '@/lib/env'
import { STATUS_LABELS, isInquiryStatus } from '@fa/core/inquiries/state'
import { isEmailFaked, logFakeSend } from '@/lib/email-fake'
import { OfferSlaFaEmail, offerSlaFaSubject, offerSlaFaText, type OfferSlaFaEmailProps } from '@/emails/offer-sla-fa'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Not waiting for an offer: paid or later, closed, or postponed until the client comes back.
 * `handed_over` is the retired value that means paid (FA-A.20).
 */
const NOT_WAITING = '(paid,handed_over,completed,lost,cancelled,postponed)'

export async function GET(req: NextRequest): Promise<NextResponse> {
  const secret = env.CRON_SECRET
  const auth   = req.headers.get('authorization')
  if (!secret || !auth || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const svc     = createServiceClient()
  const cutoff  = new Date(Date.now() - 48 * 3_600_000).toISOString()

  const { data, error } = await svc
    .from('inquiries')
    .select('id, angler_name, trip_country, status, created_at')
    .is('offer_sent_at', null)
    .eq('external_offer_sent', false)
    .not('status', 'in', NOT_WAITING)
    .lt('created_at', cutoff)
    .order('created_at', { ascending: true })

  if (error != null) {
    console.error('[offer-sla cron] query error:', error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const overdue = data ?? []
  console.log(`[offer-sla cron] ${overdue.length} overdue inquiries`)

  if (overdue.length === 0) {
    return NextResponse.json({ overdue: 0 })
  }

  if (!env.OWNER_EMAIL) {
    console.log('[offer-sla cron] OWNER_EMAIL not set — skipping mail')
    return NextResponse.json({ overdue: overdue.length, mailed: false })
  }

  const baseUrl = env.NEXT_PUBLIC_APP_URL
  const mail: OfferSlaFaEmailProps = {
    rows: overdue.map(row => ({
      name:     row.angler_name ?? '—',
      country:  row.trip_country ?? '—',
      status:   isInquiryStatus(row.status) ? STATUS_LABELS[row.status] : row.status,
      hours:    Math.floor((Date.now() - new Date(row.created_at).getTime()) / 3_600_000),
      adminUrl: `${baseUrl}/admin/inquiries/${row.id}`,
    })),
    listUrl: `${baseUrl}/admin/inquiries`,
  }

  if (isEmailFaked()) {
    logFakeSend('offer-sla digest', env.OWNER_EMAIL)
    return NextResponse.json({ overdue: overdue.length, mailed: false, faked: true })
  }

  const sendRes = await fetch('https://api.resend.com/emails', {
    method:  'POST',
    headers: {
      Authorization:  `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body:  JSON.stringify({
      from:    env.FA_FROM_EMAIL,
      to:      env.OWNER_EMAIL,
      subject: offerSlaFaSubject(mail),
      html:    await render(createElement(OfferSlaFaEmail, mail)),
      text:    offerSlaFaText(mail),
    }),
    cache: 'no-store',
  })

  if (!sendRes.ok) {
    const bodyText = await sendRes.text().catch(() => '(no body)')
    console.error('[offer-sla cron] email error:', sendRes.status, bodyText)
    return NextResponse.json({ overdue: overdue.length, mailed: false, emailError: sendRes.status }, { status: 500 })
  }

  return NextResponse.json({ overdue: overdue.length, mailed: true })
}

// Vercel Cron invokes GET; also accept POST for manual curl testing
export const POST = GET
