'use client'

/**
 * The offer's CMS page in the experience panel (FA-7.13): "Create CMS page" (hidden, a starting
 * layout), "Edit" (the sections in /admin/pages/<id>), "Preview", and the switch "On the site: old /
 * new" — the page's `visible`. A refused switch shows the server's reasons; the panel lists the same
 * reasons ahead of time (both come from `cmsGoLiveProblems`).
 */
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { createExperienceCmsPage, setExperienceCmsLive, type ExperienceCmsResult } from '@/actions/experience-cms'

type Props = {
  experienceId: string
  slug: string
  page: { id: string; visible: boolean } | null
  problems: string[]
}

const button = 'inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold f-body disabled:opacity-40 disabled:cursor-not-allowed'
const outline = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }

export function CmsPagePanel({ experienceId, slug, page, problems }: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [result, setResult] = useState<ExperienceCmsResult | null>(null)

  function run(action: () => Promise<ExperienceCmsResult>) {
    setResult(null)
    start(async () => {
      const r = await action()
      setResult(r)
      if (r.success) router.refresh()
    })
  }

  return (
    <section className="rounded-2xl p-6 mb-8" style={{ background: '#FDFAF7', border: '1px solid rgba(10,46,77,0.1)' }} data-testid="cms-panel">
      <h2 className="text-lg font-bold f-display text-[#0A2E4D] mb-1">CMS page</h2>
      <p className="text-sm f-body mb-5" style={{ color: 'rgba(10,46,77,0.55)' }}>
        A page built from sections under the same address, /experiences/{slug}. Price, guides and inquiries stay with the offer.
      </p>

      {page == null ? (
        <button type="button" className={button} style={{ background: '#0A2E4D', color: '#fff' }} disabled={pending}
          onClick={() => run(() => createExperienceCmsPage(experienceId))} data-testid="cms-create">
          Create CMS page
        </button>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-3">
            <a href={`/admin/pages/${page.id}`} className={button} style={outline} data-testid="cms-edit">Edit</a>
            <a href={`/experiences/${slug}/preview`} target="_blank" rel="noreferrer" className={button} style={outline} data-testid="cms-preview">
              Preview <ExternalLink size={14} />
            </a>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] f-body" style={{ color: 'rgba(10,46,77,0.45)' }}>On the site</span>
            <div role="radiogroup" aria-label="On the site" className="inline-flex w-fit rounded-xl p-1" style={{ background: 'rgba(10,46,77,0.07)' }}>
              {([['old', false], ['new', true]] as const).map(([label, live]) => {
                const on = page.visible === live
                return (
                  <button key={label} type="button" role="radio" aria-checked={on} disabled={pending || on}
                    className="h-8 rounded-lg px-4 text-sm font-semibold f-body disabled:cursor-default"
                    style={on ? { background: '#0A2E4D', color: '#fff' } : { color: '#0A2E4D' }}
                    onClick={() => run(() => setExperienceCmsLive(experienceId, live))} data-testid={`cms-switch-${label}`}>
                    {label === 'old' ? 'Old page' : 'New page'}
                  </button>
                )
              })}
            </div>
            <p className="text-sm f-body" style={{ color: '#0A2E4D' }} data-testid="cms-state">
              {page.visible ? 'The new page is live.' : 'The old page is live; the new one is hidden.'}
            </p>
          </div>

          {!page.visible && problems.length > 0 && (
            <div className="text-sm f-body" style={{ color: '#92400E' }} data-testid="cms-problems">
              <p className="font-semibold mb-1">Not ready to go live:</p>
              <ul className="list-disc pl-5">{problems.map(p => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
        </div>
      )}

      {result != null && !result.success && (
        <div role="alert" className="mt-4 text-sm f-body" style={{ color: '#B91C1C' }} data-testid="cms-error">
          <p className="font-semibold">{result.error}</p>
          {result.problems != null && !(page != null && !page.visible && problems.length > 0) && <ul className="list-disc pl-5 mt-1">{result.problems.map(p => <li key={p}>{p}</li>)}</ul>}
        </div>
      )}
    </section>
  )
}
