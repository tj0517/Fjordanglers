import { Fragment } from 'react'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { guideAmountText } from '@fa/core/inquiries/client-ready'
import { clientForGuide } from '@fa/core/inquiries/guide-clients'
import { offerForGuide } from '@fa/core/offers/guide-offer'
import { createServiceClient } from '@fa/db/server'
import { cardSummaryText, contactLinks } from '@/lib/guide-panel/clients'
import { sessionGuide } from '@/lib/guide-panel/queries'

export const revalidate = 0

// No client name here: a title ends up in the browser's history and in analytics.
export const metadata = { title: 'Client — Guide Dashboard' }

/** FA-M.23 — one client of the signed-in guide: contact, what the guide receives and the offer (FA-M.24). */
export default async function GuideClientPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, sessionGuide()])
  if (me.kind === 'signed_out') redirect(`/login?next=${encodeURIComponent(`/dashboard/clients/${id}`)}`)
  // The layout shows the no-listing notice before this page renders; this is a fallback.
  if (me.kind === 'no_listing') notFound()

  // Another guide's, cancelled, incomplete or non-existent client: all the same answer.
  const client = await clientForGuide(me.guideId, id)
  if (client == null) notFound()

  // Only now: this guide sees this client.
  const offer = await offerForGuide(createServiceClient(), client.inquiryId)
  const { call, whatsapp, email } = contactLinks(client)

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-10 max-w-2xl">

      <Link href="/dashboard/clients" className="inline-block text-sm f-body py-2 -mt-2 mb-3"
        style={{ color: 'rgba(10,46,77,0.6)', textDecoration: 'none' }}>
        ‹ Clients
      </Link>

      <h1 className="text-3xl font-bold f-display break-words" style={{ color: '#0A2E4D' }}>{client.name}</h1>
      <p className="text-sm f-body mt-1" style={{ color: 'rgba(10,46,77,0.6)' }} data-testid="client-summary">
        {cardSummaryText(client)}
      </p>

      {(call ?? whatsapp ?? email) != null && (
        <div className="flex flex-wrap gap-2.5 mt-5" data-testid="client-contact">
          {call != null && <ContactLink href={call}>Call</ContactLink>}
          {whatsapp != null && <ContactLink href={whatsapp} newTab>WhatsApp</ContactLink>}
          {email != null && <ContactLink href={email}>Email</ContactLink>}
        </div>
      )}

      <dl className="rounded-2xl px-4 py-3.5 mt-6 flex flex-col gap-2 f-body" data-testid="client-amount"
        style={{ background: '#FDFAF7', border: '1px solid rgba(10,46,77,0.08)', color: '#0A2E4D' }}>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-[11px] uppercase tracking-[0.18em] font-bold" style={{ color: 'rgba(10,46,77,0.6)' }}>
            You receive
          </dt>
          <dd className="text-lg font-bold tabular-nums">{guideAmountText(client.amountCents, client.currency)}</dd>
        </div>
        {client.lines.map((line, i) => (
          <div key={i} className="flex items-baseline justify-between gap-3 text-sm" data-testid="client-amount-line">
            <dt className="min-w-0 break-words" style={{ color: 'rgba(10,46,77,0.7)' }}>{line.name}</dt>
            <dd className="flex-shrink-0 tabular-nums">{guideAmountText(line.cents, client.currency)}</dd>
          </div>
        ))}
      </dl>

      {offer.length > 0 && (
        <section className="rounded-2xl px-4 py-3.5 mt-4 f-body" data-testid="client-offer"
          style={{ background: '#FDFAF7', border: '1px solid rgba(10,46,77,0.08)', color: '#0A2E4D' }}>
          <h2 className="text-[11px] uppercase tracking-[0.18em] font-bold mb-2.5" style={{ color: 'rgba(10,46,77,0.6)' }}>
            The offer
          </h2>
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm">
            {offer.map(({ label, text }) => (
              <Fragment key={label}>
                <dt style={{ color: 'rgba(10,46,77,0.7)' }}>{label}</dt>
                <dd className="min-w-0 whitespace-pre-line break-words">{text}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      )}

    </div>
  )
}

function ContactLink({ href, newTab = false, children }: { href: string; newTab?: boolean; children: React.ReactNode }) {
  return (
    <a href={href} {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="text-sm font-bold f-body px-5 py-3 rounded-xl"
      style={{ color: '#0A2E4D', border: '1px solid rgba(10,46,77,0.25)', textDecoration: 'none' }}>
      {children}
    </a>
  )
}
