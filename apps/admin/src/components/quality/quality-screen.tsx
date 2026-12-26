import { Link } from '@/components/ui/link'
import type { Quality } from '@fa/core/quality/read'
import type { GuideResult, ReviewClientRow } from '@fa/core/quality/rules'
import { ProblemStory } from '@/components/inquiries/problem-story'
import { SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { RowLink } from '@/components/ui/row-link'
import { EmptyState } from '@/components/ui/states'
import { RIGHT, ROW, ROWS, ROW_HEAD, TD, TH, Table } from '@/components/ui/table'
import { Tile } from '@/components/ui/tile'
import { momentText } from '@/lib/inquiry-list'
import { dayText } from '@/lib/money-text'

const NO_GUIDE = 'no guide'

/** "Quality" (FA-A.41): whom to ask for a review, what went wrong, and how each guide's trips turned out. */
export function QualityScreen({ data, year, now }: { data: Quality; year: string; now: number }) {
  const { toAsk, reviewed, problems, guides, left } = data
  return (
    <>
      <PageHeader crumbs={[['Quality']]} label="FjordAnglers Admin" title="Quality" />
      <PageBody>
        <section aria-label="Ask for a review" className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>Ask for a review</h2>
          {toAsk.length === 0
            ? <EmptyState title="No one to ask." />
            : <Clients name="ask" rows={toAsk} year={year} now={now} href={id => `/inquiries/${id}?message=review`} />}
          {reviewed.length > 0 && (
            <>
              <h3 className="mt-2 text-[13.5px] font-semibold text-primary">Already left a review</h3>
              <Clients name="reviewed" rows={reviewed} year={year} now={now} href={id => `/inquiries/${id}`} />
            </>
          )}
        </section>

        <section aria-label="Problems" className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>Problems</h2>
          {problems.length === 0
            ? <EmptyState title="No problems." />
            : (
              <ul className={ROWS}>
                {problems.map(problem => (
                  <li key={problem.id} data-problem={problem.resolved == null ? 'open' : 'closed'} className={ROW}>
                    <p>
                      <span className="font-semibold">{problem.resolved == null ? 'Open' : 'Closed'}</span>
                      {' · '}{problem.guide ?? NO_GUIDE}{' · '}
                      <Link href={`/inquiries/${problem.inquiryId}?tab=offer`} className="underline-offset-2 hover:underline">{problem.client}</Link>
                    </p>
                    <div><ProblemStory incident={problem} now={now} /></div>
                  </li>
                ))}
              </ul>
            )}
        </section>

        <section aria-label="Guides" className="flex flex-col gap-2">
          <h2 className={SECTION_TITLE}>Guides</h2>
          {guides.length === 0 ? <EmptyState title="No guides." /> : <Guides rows={guides} />}
        </section>

        <section aria-label="Reviews left" className="grid grid-cols-1 lg:max-w-[260px]">
          <Tile label="Reviews left" value={`${left.reviews} of ${left.trips}`}>
            {left.percent != null && <span className="text-[13.5px] text-muted">{left.percent}%</span>}
          </Tile>
        </section>
      </PageBody>
    </>
  )
}

interface ClientsProps { name: string; rows: ReviewClientRow[]; year: string; now: number; href: (id: string) => string }

/** One markup, as in "Opieka": a table on a wide screen, a list of rows on a phone. */
function Clients({ name, rows, year, now, href }: ClientsProps) {
  return (
    <Table className="block lg:table" data-table={name}>
      <thead className="hidden lg:table-header-group">
        <tr>
          <th scope="col" className={TH}>Client</th>
          <th scope="col" className={TH}>Trip ended</th>
          <th scope="col" className={TH}>Trustpilot link</th>
        </tr>
      </thead>
      <tbody className="block lg:table-row-group">
        {rows.map(row => (
          <RowLink key={row.id} data-client={row.id} className="grid grid-cols-2 gap-x-3 gap-y-1 border-b border-line-soft px-3.5 py-3 last:border-0 hover:bg-wash lg:table-row lg:p-0">
            <td className={`col-span-2 block lg:table-cell ${ROW_HEAD} max-lg:p-0`}>
              <Link href={href(row.id)}>{row.client}</Link>
              <span className="block text-[12.5px] font-normal text-muted">{row.guide ?? NO_GUIDE}</span>
            </td>
            <td className={`block lg:table-cell ${TD} max-lg:p-0 max-lg:text-[12.5px]`}>
              <span className="text-muted lg:hidden">Trip ended </span>{row.tripEnd == null ? '—' : dayText(row.tripEnd, year)}
            </td>
            <td className={`block lg:table-cell ${TD} max-lg:p-0 max-lg:text-[12.5px]`} data-link={row.linkSentAt == null ? 'not-sent' : 'sent'}>
              <span className="text-muted lg:hidden">Trustpilot link </span>{row.linkSentAt == null ? 'not sent' : `sent ${momentText(row.linkSentAt, now)}`}
            </td>
          </RowLink>
        ))}
      </tbody>
    </Table>
  )
}

const RESULTS: [string, (row: GuideResult) => number][] = [
  ['Trips', row => row.trips],
  ['Problems', row => row.problems],
  ['Reviews', row => row.reviews],
]

function Guides({ rows }: { rows: GuideResult[] }) {
  return (
    <Table className="block lg:table" data-table="guides">
      <thead className="hidden lg:table-header-group">
        <tr>
          <th scope="col" className={TH}>Guide</th>
          {RESULTS.map(([label]) => <th key={label} scope="col" className={`${TH} ${RIGHT}`}>{label}</th>)}
        </tr>
      </thead>
      <tbody className="block lg:table-row-group">
        {rows.map(row => (
          <RowLink key={row.id} data-guide={row.id} className="grid grid-cols-3 gap-x-3 gap-y-1 border-b border-line-soft px-3.5 py-3 last:border-0 hover:bg-wash lg:table-row lg:p-0">
            <td className={`col-span-3 block lg:table-cell ${ROW_HEAD} max-lg:p-0`}><Link href={`/guides/${row.id}`}>{row.name}</Link></td>
            {RESULTS.map(([label, of]) => (
              <td key={label} data-count={label} className={`block tabular-nums lg:table-cell ${TD} lg:text-right max-lg:p-0 max-lg:text-[12.5px]`}>
                <span className="text-muted lg:hidden">{label} </span>{of(row)}
              </td>
            ))}
          </RowLink>
        ))}
      </tbody>
    </Table>
  )
}
