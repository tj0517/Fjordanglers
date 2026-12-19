'use client'

/**
 * The offer's CMS page in the experience panel (FA-7.13): "Create CMS page" (hidden, a starting
 * layout), "Edit" (the sections in /admin/pages/<id>), "Preview", and the switch "On the site: old /
 * new" (OfferVersionSwitch, shared with the new panel).
 */
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import type { ExperienceCmsResult } from '@fa/db/cms/offer-version-write'
import { OfferVersionSwitch } from '@fa/ui/cms/offer-version-switch'
import { createExperienceCmsPage } from '@/actions/experience-cms'
import { OldPanelCms } from '@/components/admin/old-panel-cms'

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

  function create() {
    setResult(null)
    start(async () => {
      const r = await createExperienceCmsPage(experienceId)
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
          onClick={create} data-testid="cms-create">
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

          <OldPanelCms>
            <OfferVersionSwitch experienceId={experienceId} visible={page.visible} problems={problems} />
          </OldPanelCms>
        </div>
      )}

      {result != null && !result.success && (
        <div role="alert" className="mt-4 text-sm f-body" style={{ color: '#B91C1C' }} data-testid="cms-error">
          <p className="font-semibold">{result.error}</p>
        </div>
      )}
    </section>
  )
}
