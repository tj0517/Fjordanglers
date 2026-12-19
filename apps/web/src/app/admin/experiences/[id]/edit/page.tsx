import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createServiceClient } from '@fa/db/server'
import ExperiencePageForm, { type ExperiencePageFormInitialData } from '@/components/admin/ExperiencePageForm'
import { ExperienceEditTabs } from '@/components/admin/ExperienceEditTabs'
import { ExperienceV2Editor } from '@/components/admin/experience-v2-editor/ExperienceV2Editor'
import {
  getExperienceV2Editor,
  type SpeciesDetailItem, type SpecialAttraction, type Accommodation, type Boat, type ContentBlock,
} from '@/actions/experience-pages'
import { requireAdminPage } from '@/lib/auth/admin-page'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage()

  const { id } = await params
  const svc = createServiceClient()
  const { data } = await svc.from('experience_pages').select('experience_name').eq('id', id).single()
  return { title: data ? `Edit: ${data.experience_name} — Admin` : 'Edit Experience — Admin' }
}

export default async function AdminExperienceEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdminPage()

  const { id } = await params
  const svc = createServiceClient()

  const { data: rawPage } = await svc
    .from('experience_pages')
    .select('*')
    .eq('id', id)
    .single()

  if (rawPage == null) notFound()

  // Cast to include columns added in subsequent migrations
  // Legacy boat fields kept so we can convert them to the new boats[] format
  type PageWithNewCols = typeof rawPage & {
    intro_text:           string | null
    species_details:      unknown
    // New multi-block boats column (may be null if migration hasn't run yet)
    boats:                unknown
    // Legacy single-boat columns (still in DB, used as fallback)
    boat_description:     string | null
    boat_image_url:       string | null
    special_attractions:  unknown
    what_to_bring:        unknown
    accommodations:       unknown
    faq:                  unknown
    content_photo_urls:   unknown
    content_blocks:       unknown
  }
  const page = rawPage as unknown as PageWithNewCols

  // Fetch trip options for this page
  const { data: rawOptions } = await svc
    .from('experience_page_options')
    .select('*')
    .eq('experience_page_id', id)
    .order('sort_order', { ascending: true })

  type OptionRow = {
    id: string
    experience_page_id: string
    sort_order: number
    label: string
    price_from: number
    description: string | null
    catches_text: string | null
    target_species: string[]
    boats: unknown
    season_months: number[]
    peak_months: number[]
    boat_description: string | null
    boat_image_url: string | null
    special_attractions: unknown
    meeting_point_name: string | null
    meeting_point_description: string | null
    location_lat: number | null
    location_lng: number | null
    what_to_bring: string[]
    includes: string[]
    excludes: string[]
    content_blocks: unknown
    faq: unknown
    created_at: string
    updated_at: string
  }
  const initialOptions = (rawOptions ?? []) as unknown as OptionRow[]

  // Fetch guide photos if a guide is linked
  let guidePhotos: string[] = []
  if (page.guide_id) {
    const { data: photos } = await svc
      .from('guide_photos')
      .select('url')
      .eq('guide_id', page.guide_id)
      .order('sort_order', { ascending: true })
    guidePhotos = (photos ?? []).map(p => p.url).filter(Boolean)
  }

  // Everything the "Offer v2" tab edits, through the data layer (FA-1.56).
  const v2 = await getExperienceV2Editor(id)
  if (v2 == null) notFound()

  const initialData: ExperiencePageFormInitialData = {
    experience_name:           page.experience_name,
    slug:                      page.slug,
    country:                   page.country,
    region:                    page.region,
    price_from:                Number(page.price_from),
    season_start:              page.season_start ?? null,
    season_end:                page.season_end ?? null,
    status:                    (page.status as 'draft' | 'active' | 'archived') ?? 'draft',
    difficulty:                page.difficulty ?? null,
    physical_effort:           page.physical_effort ?? null,
    non_angler_friendly:       page.non_angler_friendly ?? false,
    technique:                 (page.technique as string[] | null) ?? [],
    target_species:            (page.target_species as string[] | null) ?? [],
    environment:               (page.environment as string[] | null) ?? [],
    hero_image_url:            page.hero_image_url ?? null,
    gallery_image_urls:        (page.gallery_image_urls as string[] | null) ?? [],
    views_image_urls:          page.views_image_urls ?? [],
    story_text:                page.story_text ?? null,
    catches_text:              page.catches_text ?? null,
    rod_setup:                 page.rod_setup ?? null,
    best_months:               page.best_months ?? null,
    season_months:             (page.season_months as number[] | null) ?? [],
    peak_months:               (page.peak_months as number[] | null) ?? [],
    meeting_point_name:        page.meeting_point_name ?? null,
    meeting_point_description: page.meeting_point_description ?? null,
    includes:                  (page.includes as string[] | null) ?? [],
    excludes:                  (page.excludes as string[] | null) ?? [],
    meta_title:                   page.meta_title ?? null,
    meta_description:             page.meta_description ?? null,
    og_image_url:                 page.og_image_url ?? null,
    location_lat:                 page.location_lat ?? null,
    location_lng:                 page.location_lng ?? null,
    intro_text:                   page.intro_text ?? null,
    species_details:              (page.species_details as SpeciesDetailItem[] | null) ?? [],
    boats: (() => {
      const b = (page.boats as Boat[] | null)
      if (b && b.length > 0) return b
      // Fallback: convert legacy single-boat fields to first boats block
      if (page.boat_description || page.boat_image_url) {
        return [{ heading: '', description: page.boat_description ?? '', image_url: page.boat_image_url ?? '' }]
      }
      return []
    })(),
    special_attractions: (page.special_attractions as SpecialAttraction[] | null) ?? [],
    what_to_bring:       (page.what_to_bring as string[] | null) ?? [],
    accommodations:      (page.accommodations as Accommodation[] | null) ?? [],
    faq:                 page.faq ?? [],
    content_photo_urls:  (page.content_photo_urls as string[] | null) ?? [],
    content_blocks:      (page.content_blocks as ContentBlock[] | null) ?? [],
  }

  return (
    <div className="px-6 lg:px-10 py-8 lg:py-10 max-w-[900px]">

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-8 flex-wrap">
        <Link href="/admin" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Admin</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <Link href="/admin/experiences" className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>Experiences</Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <Link href={`/admin/experiences/${id}`} className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>
          {page.experience_name}
        </Link>
        <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        <span className="text-xs f-body font-semibold" style={{ color: '#E67E50' }}>Edit</span>
      </div>

      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold f-display text-[#0A2E4D] mb-1">Edit experience page</h1>
        <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.45)' }}>
          Changes are saved immediately. Public page updates at{' '}
          <span style={{ color: '#E67E50' }}>/experiences/{page.slug}</span>
        </p>
      </div>

      <ExperienceEditTabs
        pageForm={
          <ExperiencePageForm
            mode="edit"
            experienceId={id}
            initialData={initialData}
            guidePhotos={guidePhotos}
            initialOptions={initialOptions}
          />
        }
        offerV2={<ExperienceV2Editor data={v2} />}
      />
    </div>
  )
}
