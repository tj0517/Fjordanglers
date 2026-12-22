import Link from 'next/link'
import { ProfileForm } from '@/components/guides/profile-form'
import { staffPage } from '@/lib/panel-page'

export default staffPage(() => (
  <div className="max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
    <Link href="/guides" className="text-sm f-body text-foreground/45 hover:text-foreground">← Guides</Link>
    <h1 className="mt-1 text-foreground text-3xl font-bold f-display">New guide</h1>
    <ProfileForm guide={null} photos={[]} />
  </div>
))
