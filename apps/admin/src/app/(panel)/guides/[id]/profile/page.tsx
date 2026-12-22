import Link from 'next/link'
import { notFound } from 'next/navigation'
import { listGuidePhotos } from '@fa/db/guides/files'
import { readGuideProfile } from '@fa/db/guides/profile-write'
import { GuideIdSchema } from '@fa/db/shared/guides/screen-input'
import { ProfileForm } from '@/components/guides/profile-form'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async ({ params }: { params: Promise<{ id: string }> }) => {
  const id = GuideIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const [guide, photos] = await Promise.all([readGuideProfile(id.data), listGuidePhotos(id.data)])
  if (guide == null) notFound()
  return (
    <div className="max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <Link href={`/guides/${guide.id}`} className="text-sm f-body text-foreground/45 hover:text-foreground">← {guide.profile.full_name}</Link>
      <h1 className="mt-1 text-foreground text-3xl font-bold f-display">Public profile</h1>
      <ProfileForm guide={guide} photos={photos.map(({ id: photoId, url }) => ({ id: photoId, url }))} />
    </div>
  )
})
