import Link from 'next/link'
import { staffPage } from '@/lib/panel-page'

export default staffPage(() => (
  <div className="px-4 py-6 lg:px-8 lg:py-8">
    <h1 className="text-foreground text-3xl font-bold f-display">Bot settings</h1>
    <Link href="/bot-settings/import" className="mt-6 inline-block text-sm f-body font-semibold text-primary underline underline-offset-4">Import conversations</Link>
  </div>
))
