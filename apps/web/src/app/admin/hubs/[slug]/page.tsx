import Link from 'next/link'
import { notFound } from 'next/navigation'
import { HubFieldsForm } from './hub-fields-form'
import { getHubForAdmin } from '@fa/db/hubs-admin'
import { requireAdminPage } from '@/lib/auth/admin-page'

export default async function EditHubPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdminPage()

  const { slug } = await params
  const hub = await getHubForAdmin(slug)
  if (hub == null) notFound()
  const { row } = hub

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

      <HubFieldsForm
        slug={row.slug}
        initialValues={{ h1: row.h1, seasonMonths: row.season_months, peakMonths: row.peak_months, species: row.species }}
      />
      <p className="mt-6 max-w-2xl text-sm f-body" style={{ color: 'rgba(10,46,77,0.6)' }}>
        The hub page itself — H1, intro, SEO, photo, FAQ and every section — is edited in{' '}
        <Link href="/admin/pages" className="underline font-semibold">Pages</Link>; the season calendars of
        the “When are you coming?” picker in{' '}
        <Link href="/admin/pages/shared" className="underline font-semibold">Shared sections</Link>.
      </p>

    </div>
  )
}
