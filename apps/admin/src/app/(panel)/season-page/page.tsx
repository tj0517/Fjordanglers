import { listSignups, type PanelSignup } from '@fa/db/newsletter'
import { getSeasonPageForPanel } from '@fa/db/season-page'
import { SEASON_PAGE_GROUPS, type SeasonPageKey } from '@fa/db/shared/season-page/texts'
import { buttonClass, CARD } from '@/components/ui/controls'
import { SeasonPageEditor } from '@/components/season-page/season-page-editor'
import { staffPage } from '@/lib/panel-page'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Warsaw' })

export default staffPage(async () => {
  const page = await getSeasonPageForPanel()
  if (page == null) return <p className="px-4 py-6 text-sm f-body text-foreground/55 lg:px-8">The page is not in the database yet.</p>
  const signups = await listSignups()
  const initial = Object.fromEntries(SEASON_PAGE_GROUPS.flatMap(group => group.fields.map(({ key }) => {
    const value = page.texts[key]
    return [key, typeof value === 'string' ? value : '']
  }))) as Record<SeasonPageKey, string>

  return (
    <div className="max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-foreground text-3xl font-bold f-display">2027 page</h1>
        {/* A plain link: a prefetch would sign a link nobody asked for. */}
        <a href="/season-page/preview" target="_blank" rel="noreferrer" className={buttonClass()}>Preview the saved page</a>
      </div>
      <p className="mt-1 text-sm f-body text-foreground/55">fjordanglers.com/2027 and the e-mail that confirms a sign-up. A saved change is on the page at once.</p>
      <SignupList signups={signups} />
      <SeasonPageEditor initial={initial} initialVisible={page.visible} />
    </div>
  )
})

function SignupList({ signups }: { signups: PanelSignup[] }) {
  const confirmed = signups.filter(signup => signup.confirmedAt != null).length
  return (
    <section className={`mt-6 ${CARD}`} aria-label="Sign-ups">
      <h2 className="px-4 pt-4 text-sm font-semibold f-body text-foreground lg:px-5">Sign-ups: {confirmed} confirmed, {signups.length - confirmed} waiting</h2>
      <p className="px-4 pb-3 text-xs f-body text-foreground/55 lg:px-5">Write only to confirmed addresses. The 10% is for crew sign-ups with a season one booking (a deposit paid in 2026 under the same address).</p>
      {signups.length > 0 && (
        <div className="max-h-96 overflow-auto border-t border-primary/8">
          <table className="w-full text-left text-sm f-body text-foreground">
            <thead className="text-xs text-foreground/45"><tr><th className="px-4 py-2 lg:px-5">E-mail</th><th className="px-2">Form</th><th className="px-2">Signed up</th><th className="px-2">Confirmed</th><th className="px-2">Season one booking</th></tr></thead>
            <tbody className="divide-y divide-primary/8">
              {signups.map(signup => (
                <tr key={signup.id}>
                  <td className="px-4 py-2 lg:px-5">{signup.email}</td>
                  <td className="px-2">{signup.list === 'season_one_crew' ? 'Crew, 10%' : 'News'}</td>
                  <td className="px-2 whitespace-nowrap">{day(signup.requestedAt)}</td>
                  <td className="px-2 whitespace-nowrap">{signup.confirmedAt != null ? day(signup.confirmedAt) : 'No'}</td>
                  <td className="px-2">{signup.seasonOneBooking ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
