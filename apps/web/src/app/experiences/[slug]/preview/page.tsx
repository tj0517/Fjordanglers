/**
 * /experiences/[slug]/preview — admin-only preview of template v2 (FA-1.52).
 *
 * Reached through src/proxy.ts, which rewrites /experiences/<slug>?preview=v2
 * here for requests with an admin session. That rewrite is a convenience, never
 * the gate: this route checks the session itself, and anyone who is not an
 * admin gets 404 — including a direct hit on this URL. FA-A.30: or opens it with a
 * signed link from the new panel (lib/cms/preview-access.ts).
 *
 * force-dynamic because the answer depends on the caller's session; noindex
 * because it must never enter the index next to the public page.
 *
 * FA-7.13: the same address previews the offer's CMS page when it has one — the link /admin/pages
 * and the experience panel give (`<page address>/preview`, FA-7.11's convention). `?preview=v2`
 * (the v2 editor's link, kept by the proxy's rewrite) always previews v2, as before; an offer with
 * no CMS page previews v2 as before.
 */

import { notFound } from 'next/navigation'
import { getExperienceRouting } from '@fa/db/queries'
import ExperienceV2 from '../_v2/ExperienceV2'
import ExperienceCms from '../_cms/ExperienceCms'
import { getExperienceCmsAdmin } from '@fa/db/landing-experience'
import { previewAccess } from '@/lib/cms/preview-access'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'v2 preview',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
}

export default async function ExperienceV2PreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params

  const query = await searchParams
  const access = await previewAccess(query)
  if (access == null) notFound()

  // Same 404 as the public page for a slug that does not exist.
  const routing = await getExperienceRouting(slug)
  if (routing == null) notFound()

  // A link from the new panel opens the CMS page it was made for, and nothing else.
  if (access.link != null) return <ExperienceCms slug={slug} experienceId={routing.experienceId} preview grant={access.link.grant} />

  if (query?.preview !== 'v2' && routing.canonicalSlug === slug) {
    const cms = await getExperienceCmsAdmin(routing.experienceId)
    if (cms?.page != null) return <ExperienceCms slug={slug} experienceId={routing.experienceId} preview />
  }

  return <ExperienceV2 slug={slug} />
}
