import Link from 'next/link'
import { ExternalLink, LayoutTemplate } from 'lucide-react'
import { listLandingPagesForAdmin } from '@/lib/supabase/landing-admin'
import { landingPagePath } from '@/lib/landing/page'

/** Date and time, in UTC: several saves a day are normal here, and the date alone would hide which was last. */
function formatChange(iso: string): string {
  return `${new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC`
}

/** /admin/pages (FA-7.02): every page built from sections, with its hub, address, visibility and last change. */
export default async function AdminLandingPagesPage() {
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
      </div>

      <div className="rounded-3xl overflow-hidden" style={{ border: '1px solid rgba(10,46,77,0.07)' }}>
        <div
          className="hidden sm:grid grid-cols-[1fr_110px_90px_150px] gap-4 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] f-body"
          style={{ background: 'rgba(10,46,77,0.04)', color: 'rgba(10,46,77,0.5)' }}
        >
          <span>Page</span><span>Visible</span><span>Sections</span><span>Last change</span>
        </div>
        {pages.length === 0 && <p className="px-5 py-6 text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>No pages yet.</p>}
        {pages.map((p, i) => {
          const path = landingPagePath(p.hubSlug, p.slug)
          return (
            <div
              key={p.id}
              data-testid={`landing-page-row-${p.hubSlug}-${p.slug}`}
              className="grid sm:grid-cols-[1fr_110px_90px_150px] gap-x-4 gap-y-1 px-5 py-4 items-center"
              style={{ background: i % 2 === 0 ? '#FDFAF7' : '#FAF6F0', borderTop: i > 0 ? '1px solid rgba(10,46,77,0.05)' : undefined }}
            >
              <div className="min-w-0">
                <Link href={`/admin/pages/${p.id}`} className="text-sm font-semibold f-body hover:underline" style={{ color: '#0A2E4D' }}>
                  {p.h1}
                </Link>
                <p className="text-[11px] f-body mt-0.5 flex items-center gap-2 flex-wrap" style={{ color: 'rgba(10,46,77,0.5)' }}>
                  <span>Hub: {p.hubSlug}</span>
                  <span>{path}</span>
                  <Link href={`${path}/preview`} target="_blank" className="inline-flex items-center gap-1 underline">
                    Preview <ExternalLink size={10} />
                  </Link>
                  {p.visible && (
                    <Link href={path} target="_blank" className="inline-flex items-center gap-1 underline">
                      Live <ExternalLink size={10} />
                    </Link>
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
    </div>
  )
}
