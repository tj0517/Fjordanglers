import { Link } from '@/components/ui/link'
import { NotAScreen } from '@/components/screens'
import { buttonClass } from '@/components/ui/controls'
import { MessageScreen } from '@/components/ui/states'

/** An address inside the panel that leads nowhere: an unknown inquiry, guide, e-mail or page. The same box as "No access". */
export default function NotFound() {
  return (
    <>
      <NotAScreen />
      <MessageScreen
        crumbs={[['Not found']]} title="Not found" text="This page could not be found."
        action={<Link href="/inquiries" className={`${buttonClass('plain', 'sm')} mt-2`}>Back to Inquiries</Link>}
      />
    </>
  )
}
