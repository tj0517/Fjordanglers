import Link from 'next/link'

/**
 * FA-M.14 — the way on after connecting a calendar from the signed link, where the guide has no session:
 * sign in to the app, landing on the calendar. Or just close the page.
 */
const OPEN_APP_HREF = '/login?next=/dashboard/calendar'

export function OpenAppLink() {
  return (
    <div className="mt-6 flex flex-col gap-3" data-testid="open-app">
      <Link href={OPEN_APP_HREF}
        className="h-[50px] rounded-xl text-base font-semibold flex items-center justify-center px-5"
        style={{ background: '#E67E50', color: '#0A2E4D', textDecoration: 'none' }}>
        Open FjordAnglers app
      </Link>
      <p className="text-sm text-center" style={{ color: '#4A5F73' }}>You can also close this page.</p>
    </div>
  )
}
