import { listSignups, type PanelSignup } from '@fa/db/newsletter'
import { getSeasonPageForPanel } from '@fa/db/season-page'
import { SEASON_PAGE_GROUPS, type SeasonPageKey } from '@fa/db/shared/season-page/texts'
import { buttonClass, SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { Table, TD, TH } from '@/components/ui/table'
import { SeasonPageEditor } from '@/components/season-page/season-page-editor'
import { staffPage } from '@/lib/panel-page'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Warsaw' })

const HEAD = { crumbs: [['2027 page']] as [string][], label: 'FjordAnglers Admin', title: '2027 page' }

export default staffPage(async () => {
  const page = await getSeasonPageForPanel()
  if (page == null) {
    return (
      <>
        <PageHeader {...HEAD} />
        <PageBody><EmptyState title="The page is not in the database yet." /></PageBody>
      </>
    )
  }
  const signups = await listSignups()
  const initial = Object.fromEntries(SEASON_PAGE_GROUPS.flatMap(group => group.fields.map(({ key }) => {
    const value = page.texts[key]
    return [key, typeof value === 'string' ? value : '']
  }))) as Record<SeasonPageKey, string>

  return (
    <>
      <PageHeader
        {...HEAD}
        sub="fjordanglers.com/2027 and the e-mail that confirms a sign-up. A saved change is on the page at once."
        // A plain link: a prefetch would sign a link nobody asked for.
        actions={<a href="/season-page/preview" target="_blank" rel="noreferrer" className={buttonClass()}>Preview the saved page</a>}
      />
      <PageBody className="max-w-5xl">
        <SignupList signups={signups} />
        <SeasonPageEditor initial={initial} initialVisible={page.visible} />
      </PageBody>
    </>
  )
})

function SignupList({ signups }: { signups: PanelSignup[] }) {
  const confirmed = signups.filter(signup => signup.confirmedAt != null).length
  return (
    <section className="flex flex-col gap-2.5" aria-label="Sign-ups">
      <h2 className={SECTION_TITLE}>Sign-ups: {confirmed} confirmed, {signups.length - confirmed} waiting</h2>
      <p className="text-[12.5px] text-muted">Write only to confirmed addresses. The 10% is for crew sign-ups with a season one booking (a deposit paid in 2026 under the same address).</p>
      {signups.length > 0 && (
        <div className="max-h-96 overflow-auto">
          <Table>
            <thead><tr><th className={TH}>E-mail</th><th className={TH}>Form</th><th className={TH}>Signed up</th><th className={TH}>Confirmed</th><th className={TH}>Season one booking</th></tr></thead>
            <tbody>
              {signups.map(signup => (
                <tr key={signup.id}>
                  <td className={TD}>{signup.email}</td>
                  <td className={`${TD} whitespace-nowrap`}>{signup.list === 'season_one_crew' ? 'Crew, 10%' : 'News'}</td>
                  <td className={`${TD} whitespace-nowrap`}>{day(signup.requestedAt)}</td>
                  <td className={`${TD} whitespace-nowrap`}>{signup.confirmedAt != null ? day(signup.confirmedAt) : 'No'}</td>
                  <td className={TD}>{signup.seasonOneBooking ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </section>
  )
}
