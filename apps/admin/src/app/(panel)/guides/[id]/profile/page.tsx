import { notFound } from 'next/navigation'
import { listGuidePhotos } from '@fa/db/guides/files'
import { readGuideTripChoices } from '@fa/db/guide-trips'
import { readGuideScreen } from '@fa/db/guides/profile-write'
import { GuideIdSchema } from '@fa/db/shared/guides/screen-input'
import { ProfileEditor } from '@/components/guides/profile-editor'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async ({ params }: { params: Promise<{ id: string }> }) => {
  const id = GuideIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const [guide, photos, trips] = await Promise.all([readGuideScreen(id.data), listGuidePhotos(id.data), readGuideTripChoices(id.data)])
  if (guide == null) notFound()
  return <ProfileEditor guide={guide} trips={trips} photos={photos.map(({ id: photoId, url }) => ({ id: photoId, url }))} />
})
