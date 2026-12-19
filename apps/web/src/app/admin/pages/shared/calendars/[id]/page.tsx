import Link from 'next/link'
import { notFound } from 'next/navigation'
import { env } from '@/lib/env'
import { getSeasonCalendarForAdmin } from '@fa/db/landing-shared'
import { photosIn, toFormValue } from '@/lib/landing/editor'
import { hubSeasonCalendarFormSchema } from '@fa/db/shared/landing/section-types'
import { SeasonCalendarEditor } from '@/components/admin/landing/season-calendar-editor'
import { requireAdminPage } from '@/lib/auth/admin-page'

/** /admin/pages/shared/calendars/<id> (FA-7.12): one named season calendar of a hub. */
export default async function EditSeasonCalendarPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()

  const { id } = await params
  const calendar = await getSeasonCalendarForAdmin(id)
  if (calendar == null) notFound()
  const library = [...new Map(photosIn([calendar.months, calendar.species]).map(p => [p.path, { path: p.path, alt: '' }])).values()]

  return (
    <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[900px]">
      <div className="flex items-center gap-2 mb-8 flex-wrap">
        <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <Link href="/admin/pages" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Pages</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <Link href="/admin/pages/shared" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Shared</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>/{calendar.hubSlug} · {calendar.name}</span>
      </div>

      <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-1">
        Season calendar — /{calendar.hubSlug} · {calendar.name}
        {calendar.isDefault && <span className="ml-2 align-middle text-[11px] font-semibold uppercase tracking-[0.1em] px-2 py-0.5 rounded-full" style={{ background: 'rgba(230,126,80,0.14)', color: '#B4532A' }}>Default</span>}
      </h1>
      <p className="text-sm f-body mb-8" style={{ color: 'rgba(10,46,77,0.5)' }}>
        The months and species tiles of the “Where and when” section and the species the forms offer.
      </p>

      <SeasonCalendarEditor
        id={calendar.id}
        hubSlug={calendar.hubSlug}
        supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL}
        schema={hubSeasonCalendarFormSchema()}
        library={library}
        isDefault={calendar.isDefault}
        hubCalendarCount={calendar.hubCalendarCount}
        drawnBy={[...calendar.chosenBy, ...calendar.drawnByDefault]}
        chosenBy={calendar.chosenBy}
        pagesWithoutChoice={calendar.hubPagesWithoutChoice}
        initial={{ name: calendar.name, content: { months: toFormValue(calendar.months), species: toFormValue(calendar.species) } }}
      />
    </div>
  )
}
