import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { warsawToday } from '@fa/core/inquiries/dates'
import { clientsForGuide, type GuideClient } from '@fa/core/inquiries/guide-clients'
import { inquiriesWithOffer } from '@fa/core/offers/guide-offer'
import { createServiceClient } from '@fa/db/server'
import { PageInfo } from '@/components/dashboard/page-info'
import { PAGE_INFO } from '@/components/dashboard/page-info-texts'
import { groupClients, rowDatesText, rowDetailsText } from '@/lib/guide-panel/clients'
import { sessionGuide } from '@/lib/guide-panel/queries'

export const revalidate = 0

export const metadata = { title: 'Clients — Guide Dashboard' }

/**
 * FA-M.23 — the guide's own confirmed clients. Contact details and the amount are only on the client's
 * page: nothing of them may get into this response. Of an offer it says only that there is one (FA-M.24).
 */
export default async function GuideClientsPage() {
  const me = await sessionGuide()
  if (me.kind === 'signed_out') redirect('/login?next=/dashboard/clients')
  // The layout shows the no-listing notice before this page renders; this is a fallback.
  if (me.kind === 'no_listing') notFound()

  const clients = await clientsForGuide(me.guideId)
  const offers = await inquiriesWithOffer(createServiceClient(), clients.map(c => c.inquiryId))
  const { upcoming, undated, past } = groupClients(clients, warsawToday())

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-10 max-w-2xl">

      <div className="mb-6">
        <PageInfo text={PAGE_INFO.clients}>
          <h1 className="text-3xl font-bold f-display" style={{ color: '#0A2E4D' }}>
            Clients
          </h1>
        </PageInfo>
      </div>

      {clients.length === 0 ? (
        <div className="rounded-2xl px-6 py-10 text-center" data-testid="clients-empty"
          style={{ background: '#FDFAF7', border: '1px solid rgba(10,46,77,0.07)' }}>
          <p className="text-sm f-body leading-relaxed" style={{ color: '#0A2E4D' }}>
            No clients yet. Confirmed trips will show up here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-7">
          {upcoming.length > 0 && (
            <section data-testid="clients-upcoming">
              <GroupTitle>Upcoming</GroupTitle>
              <ClientRows clients={upcoming} offers={offers} />
            </section>
          )}
          {undated.length > 0 && (
            <section data-testid="clients-undated">
              <GroupTitle>Dates not set</GroupTitle>
              <ClientRows clients={undated} offers={offers} />
            </section>
          )}
          {past.length > 0 && (
            <details className="group" data-testid="clients-past">
              <summary className="flex items-center gap-1.5 py-2 -my-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <GroupTitle>Past</GroupTitle>
                <ChevronDown size={14} strokeWidth={2} aria-hidden className="transition-transform group-open:rotate-180"
                  style={{ color: 'rgba(10,46,77,0.45)' }} />
              </summary>
              <div className="mt-2.5"><ClientRows clients={past} offers={offers} /></div>
            </details>
          )}
        </div>
      )}

    </div>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function GroupTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[11px] uppercase tracking-[0.18em] font-bold f-body [section>&]:mb-2.5"
      style={{ color: 'rgba(10,46,77,0.45)' }}>
      {children}
    </h2>
  )
}

function ClientRows({ clients, offers }: { clients: GuideClient[]; offers: ReadonlySet<string> }) {
  return (
    <ul className="flex flex-col gap-3">
      {clients.map(client => {
        const details = rowDetailsText(client, offers.has(client.inquiryId))
        return (
          <li key={client.inquiryId} data-testid="client-row">
            <Link href={`/dashboard/clients/${client.inquiryId}`} className="block rounded-2xl px-4 py-3.5"
              style={{ background: '#FDFAF7', border: '1px solid rgba(10,46,77,0.08)', textDecoration: 'none' }}>
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-base font-bold f-body min-w-0 break-words" style={{ color: '#0A2E4D' }}>
                  {client.name}
                </span>
                <span className="text-sm f-body flex-shrink-0" style={{ color: '#0A2E4D' }}>
                  {rowDatesText(client)}
                </span>
              </span>
              {details !== '' && (
                <span className="block text-xs f-body mt-1" style={{ color: 'rgba(10,46,77,0.6)' }}>{details}</span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
