import Link from 'next/link'
import { notFound } from 'next/navigation'
import { HubContentForm } from '@/components/admin/hub-content-form'
import { HubSeasonCalendarForm } from '@/components/admin/hub-season-calendar-form'
import { getHubForAdmin, getHubSeasonCalendarForAdmin } from '@/lib/supabase/hubs-admin'
import { parseFaq } from '@/lib/experience-v2-content'
import { env } from '@/lib/env'
import { toFormValue } from '@/lib/landing/editor'
import { hubSeasonCalendarFormSchema, hubSeasonCalendarSchema } from '@/lib/landing/section-types'

export default async function EditHubPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const [hub, calendar] = await Promise.all([getHubForAdmin(slug), getHubSeasonCalendarForAdmin(slug)])

  if (hub == null || calendar == null) notFound()
  const { row } = hub
  // The calendar's own photos are its "choose from this hub" library.
  const stored = hubSeasonCalendarSchema.safeParse({ months: calendar.months, species: calendar.species })
  const calendarLibrary = stored.success ? stored.data.species.flatMap(sp => sp.photo == null ? [] : [{ path: sp.photo.path, alt: sp.photo.alt }]) : []

  return (
    <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[1100px]">

      <div className="flex items-center gap-2 mb-8">
        <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <Link href="/admin/hubs" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Hubs</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>{row.slug}</span>
      </div>

      <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-2">Edit hub</h1>
      <p className="text-sm f-body mb-8" style={{ color: 'rgba(10,46,77,0.5)' }}>
        /{row.slug} — {row.h1}
      </p>

      <HubContentForm
        slug={row.slug}
        initialValues={{
          h1: row.h1,
          intro: row.intro,
          metaTitle: row.meta_title,
          metaDescription: row.meta_description,
          seasonMonths: row.season_months,
          peakMonths: row.peak_months,
          seasonNote: row.season_note ?? '',
          species: row.species,
          faq: parseFaq(row.faq),
          heroQuoteText: row.hero_quote_text ?? '',
          heroQuoteAuthor: row.hero_quote_author ?? '',
          heroQuoteCountry: row.hero_quote_country ?? '',
          proofNote: row.proof_note ?? '',
          contactName: row.contact_name ?? '',
          contactEmail: row.contact_email ?? '',
          contactWhatsapp: row.contact_whatsapp ?? '',
          heroImageUrl: row.hero_image_url,
        }}
      />

      {/* tj 2026-12-13: one season calendar per hub, drawn by every "Where and when" section of its pages. */}
      <section id="season-calendar" className="mt-14 scroll-mt-6">
        <h2 className="text-[#0A2E4D] text-lg font-bold f-display mb-1">Season calendar</h2>
        <p className="text-sm f-body mb-6" style={{ color: 'rgba(10,46,77,0.5)' }}>
          The months and species of the “When are you coming?” picker — one calendar for the whole hub.
        </p>
        <HubSeasonCalendarForm
          hubSlug={row.slug}
          supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL}
          schema={hubSeasonCalendarFormSchema()}
          initial={{ months: toFormValue(calendar.months), species: toFormValue(calendar.species) }}
          library={calendarLibrary}
          pages={calendar.pages}
        />
      </section>
    </div>
  )
}
