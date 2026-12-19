import Link from 'next/link'
import { ExternalLink, LayoutTemplate } from 'lucide-react'
import { listLandingPagesForAdmin, type LandingPageListItem } from '@fa/db/landing-admin'
import { LANDING_PAGE_KINDS, type LandingPageKind } from '@fa/db/shared/landing/page'
import { requireAdminPage } from '@/lib/auth/admin-page'

/** Date and time, in UTC: several saves a day are normal here, and the date alone would hide which was last. */
function formatChange(iso: string): string {
  return `${new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC`
}

/** /admin/pages (FA-7.02): every page built from sections, grouped by kind (FA-7.11), with its hub, address, visibility and last change. */
export default async function AdminLandingPagesPage() {
  await requireAdminPage()

  const pages = await listLandingPagesForAdmin()

  return (
    <div className="px-4 sm:px-6 lg:px-10 py-6 lg:py-10 max-w-[1100px]">
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-1">
          <LayoutTemplate size={18} strokeWidth={1.6} style={{ color: '#0A2E4D' }} />
          <h1 className="text-[#0A2E4D] text-xl font-bold f-display">Pages</h1>
        </div>
        <p className="text-sm f-body max-w-xl" style={{ color: 'rgba(10,46,77,0.5)' }}>
          Pages built from sections. Every text, photo, order and visibility is edited here; a saved change is on
          the site at once — no deploy. New pages come with their content in a release.
        </p>
        <Link href="/admin/pages/shared" className="mt-3 inline-block text-sm f-body underline font-semibold" style={{ color: '#0A2E4D' }}>
          Shared sections and season calendars →
        </Link>
      </div>

      <div className="flex flex-col gap-8">
        {LANDING_PAGE_KINDS.map(kind => (
          <PageGroup key={kind} kind={kind} pages={pages.filter(p => p.kind === kind)} />
        ))}
      </div>
    </div>
  )
}

/** FA-7.11: the list is grouped by kind — what the page is decides where it lives on the site. */
const KIND_GROUPS: Record<LandingPageKind, { title: string; hint: string }> = {
  page: { title: 'Pages', hint: 'Pages under a hub, at /<hub>/<page>.' },
  hub: { title: 'Hub pages', hint: 'A country hub’s own page, at /<hub>. One per hub.' },
  experience: { title: 'Experience pages', hint: 'An offer’s page, at /experiences/<offer>. One per offer.' },
}

function PageGroup({ kind, pages }: { kind: LandingPageKind; pages: LandingPageListItem[] }) {
  const group = KIND_GROUPS[kind]
  return (
    <section data-testid={`landing-page-group-${kind}`} aria-labelledby={`landing-page-group-${kind}-title`}>
      <div className="mb-3 flex items-baseline gap-3">
        <h2 id={`landing-page-group-${kind}-title`} className="text-[#0A2E4D] text-base font-bold f-display">
          {group.title} <span className="text-sm font-normal f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>({pages.length})</span>
        </h2>
        <p className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>{group.hint}</p>
      </div>
      <div className="rounded-3xl overflow-hidden" style={{ border: '1px solid rgba(10,46,77,0.07)' }}>
        <div
          className="hidden sm:grid grid-cols-[1fr_110px_90px_150px] gap-4 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] f-body"
          style={{ background: 'rgba(10,46,77,0.04)', color: 'rgba(10,46,77,0.5)' }}
        >
          <span>Page</span><span>Visible</span><span>Sections</span><span>Last change</span>
        </div>
        {pages.length === 0 && <p className="px-5 py-6 text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>None yet.</p>}
        {pages.map((p, i) => {
          const path = p.path
          return (
            <div
              key={p.id}
              data-testid={p.kind === 'page' ? `landing-page-row-${p.hubSlug}-${p.slug}` : `landing-page-row-${p.id}`}
              className="grid sm:grid-cols-[1fr_110px_90px_150px] gap-x-4 gap-y-1 px-5 py-4 items-center"
              style={{ background: i % 2 === 0 ? '#FDFAF7' : '#FAF6F0', borderTop: i > 0 ? '1px solid rgba(10,46,77,0.05)' : undefined }}
            >
              <div className="min-w-0">
                <Link href={`/admin/pages/${p.id}`} className="text-sm font-semibold f-body hover:underline" style={{ color: '#0A2E4D' }}>
                  {p.h1}
                </Link>
                <p className="text-[11px] f-body mt-0.5 flex items-center gap-2 flex-wrap" style={{ color: 'rgba(10,46,77,0.5)' }}>
                  <span>Hub: {p.hubSlug}</span>
                  {path != null && (
                    <>
                      <span>{path}</span>
                      <Link href={`${path}/preview`} target="_blank" className="inline-flex items-center gap-1 underline">
                        Preview <ExternalLink size={10} />
                      </Link>
                      {p.visible && (
                        <Link href={path} target="_blank" className="inline-flex items-center gap-1 underline">
                          Live <ExternalLink size={10} />
                        </Link>
                      )}
                    </>
                  )}
                </p>
              </div>
              <span className="text-xs font-semibold f-body" style={{ color: p.visible ? '#1F6B3A' : 'rgba(10,46,77,0.5)' }}>
                {p.visible ? 'Public' : 'Hidden (404)'}
              </span>
              <span className="text-xs f-body tabular-nums" style={{ color: 'rgba(10,46,77,0.6)' }}>{p.sectionCount}</span>
              <span className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.6)' }}>{formatChange(p.lastChange)}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
