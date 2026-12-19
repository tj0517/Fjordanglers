import Link from 'next/link'
import { listSeasonCalendarsForAdmin, listSharedSectionsForAdmin, type PageUse } from '@fa/db/landing-shared'
import { sectionTypeLabel, sectionTypeOptions } from '@fa/db/shared/landing/section-types'
import { sharingRefusal } from '@/lib/landing/shared-section-types'
import { DESTINATION_HUBS } from '@fa/db/shared/destinations'
import { CreateSeasonCalendarForm, CreateSharedSectionForm, DeleteSharedSectionButton } from '@/components/admin/landing/shared-list'
import { requireAdminPage } from '@/lib/auth/admin-page'

const muted = { color: 'rgba(10,46,77,0.5)' }

function UsedOn({ pages, empty }: { pages: PageUse[]; empty: string }) {
  if (pages.length === 0) return <span style={muted}>{empty}</span>
  return (
    <>
      {pages.map((p, i) => (
        <span key={p.id}>
          {i > 0 && ', '}
          <Link href={`/admin/pages/${p.id}`} className="underline" style={{ color: '#0A2E4D' }}>{p.label}</Link>
        </span>
      ))}
    </>
  )
}

/**
 * /admin/pages/shared (FA-7.12): content used on several pages, edited in one place — shared
 * sections and the hubs' season calendars, each with the pages that draw it.
 */
export default async function SharedContentPage() {
  await requireAdminPage()

  const [sections, calendars] = await Promise.all([listSharedSectionsForAdmin(), listSeasonCalendarsForAdmin()])
  const shareable = sectionTypeOptions().filter(t => sharingRefusal(t.type) == null)
  const hubs = [...new Set(calendars.map(c => c.hubSlug))]

  return (
    <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[1100px]">
      <div className="flex items-center gap-2 mb-8">
        <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <Link href="/admin/pages" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Pages</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>Shared</span>
      </div>

      <h1 className="text-[#0A2E4D] text-xl font-bold f-display mb-1">Shared sections and calendars</h1>
      <p className="text-sm f-body max-w-2xl mb-10" style={muted}>
        Content used on several pages, edited once here. A change shows on every page that uses it. Each page keeps
        its own position, visibility and background for a shared section; to change one page only, detach the
        section on that page.
      </p>

      <section aria-labelledby="shared-sections-title" className="mb-14" data-testid="shared-sections">
        <h2 id="shared-sections-title" className="text-[#0A2E4D] text-lg font-bold f-display mb-4">Shared sections <span className="text-sm font-normal f-body" style={muted}>({sections.length})</span></h2>
        <div className="rounded-3xl overflow-hidden mb-6" style={{ border: '1px solid rgba(10,46,77,0.07)' }}>
          <div className="hidden sm:grid grid-cols-[1.2fr_0.8fr_1.6fr_90px] gap-4 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] f-body" style={{ background: 'rgba(10,46,77,0.04)', ...muted }}>
            <span>Name</span><span>Type</span><span>Used on</span><span />
          </div>
          {sections.length === 0 && <p className="px-5 py-4 text-sm f-body" style={muted}>No shared sections yet. Create one below, or use “Save as shared” on a page’s section.</p>}
          {sections.map(s => (
            <div key={s.id} data-testid={`shared-row-${s.id}`} className="grid sm:grid-cols-[1.2fr_0.8fr_1.6fr_90px] gap-2 sm:gap-4 px-5 py-4 items-center text-sm f-body" style={{ borderTop: '1px solid rgba(10,46,77,0.06)' }}>
              <div>
                <Link href={`/admin/pages/shared/${s.id}`} className="font-semibold hover:underline" style={{ color: '#0A2E4D' }}>{s.name}</Link>
                {s.heading != null && <p className="text-xs mt-0.5" style={muted}>{s.heading}</p>}
              </div>
              <span style={muted}>{sectionTypeLabel(s.type)}</span>
              <span className="text-xs">Used on: <UsedOn pages={s.usedOn} empty="no page yet" /></span>
              <span>{s.usedOn.length === 0 && <DeleteSharedSectionButton id={s.id} name={s.name} />}</span>
            </div>
          ))}
        </div>
        <CreateSharedSectionForm types={shareable} />
      </section>

      <section aria-labelledby="calendars-title" data-testid="season-calendars">
        <h2 id="calendars-title" className="text-[#0A2E4D] text-lg font-bold f-display mb-1">Season calendars</h2>
        <p className="text-sm f-body max-w-2xl mb-4" style={muted}>
          The months and species tiles of the “Where and when” section and the forms. A hub may have several; a page
          draws the one it picked (in the page editor), else the hub’s default.
        </p>
        {hubs.length === 0 && <p className="text-sm f-body mb-6" style={muted}>No calendars yet.</p>}
        {hubs.map(hub => (
          <div key={hub} className="rounded-3xl overflow-hidden mb-6" style={{ border: '1px solid rgba(10,46,77,0.07)' }} data-testid={`calendars-${hub}`}>
            <p className="px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] f-body" style={{ background: 'rgba(10,46,77,0.04)', ...muted }}>/{hub}</p>
            {calendars.filter(c => c.hubSlug === hub).map(c => (
              <div key={c.id} className="grid sm:grid-cols-[1fr_2fr] gap-2 sm:gap-4 px-5 py-4 items-center text-sm f-body" style={{ borderTop: '1px solid rgba(10,46,77,0.06)' }}>
                <div>
                  <Link href={`/admin/pages/shared/calendars/${c.id}`} className="font-semibold hover:underline" style={{ color: '#0A2E4D' }}>{c.name}</Link>
                  {c.isDefault && <span className="ml-2 text-[11px] font-semibold uppercase tracking-[0.1em] px-2 py-0.5 rounded-full" style={{ background: 'rgba(230,126,80,0.14)', color: '#B4532A' }}>Default</span>}
                </div>
                <div className="text-xs flex flex-col gap-1">
                  <span>Chosen by: <UsedOn pages={c.chosenBy} empty="no page" /></span>
                  {c.isDefault && <span>Drawn as the default by: <UsedOn pages={c.drawnByDefault} empty="no page" /></span>}
                </div>
              </div>
            ))}
          </div>
        ))}
        <CreateSeasonCalendarForm hubs={DESTINATION_HUBS.map(h => h.slug)} />
      </section>
    </div>
  )
}
