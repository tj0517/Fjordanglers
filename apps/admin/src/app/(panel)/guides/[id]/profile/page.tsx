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
  return <ProfileForm guide={guide} photos={photos.map(({ id: photoId, url }) => ({ id: photoId, url }))} />
})
