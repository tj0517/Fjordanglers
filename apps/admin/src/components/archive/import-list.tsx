import Link from 'next/link'
import { CONVERSATIONS_PAGE, type ArchivedConversation, type ArchivedPerson, type ImportItem } from '@fa/db/archive/screen'
import { CARD } from '@/components/ui/controls'
import { channelText, counted } from '@/lib/archive-text'
import { momentText } from '@/lib/guide-text'
import { AssignControl } from './assign-control'
import type { PersonChoice } from './assign-form'
import { Pager } from './pager'

const personText = (person: ArchivedPerson | null) => (person == null ? 'No person' : `${person.name} (${person.kind})`)

function statusText(item: ImportItem): string | null {
  if (item.status === 'processing') return 'Saving now…'
  if (item.status === 'failed' && item.failures.length === 0) return 'Stopped before the end. Upload the file again: nothing will be doubled.'
  return item.failures.length === 0 ? null : `Not imported: ${item.failures.join(', ')}`
}

function summary(item: ImportItem): string {
  const parts = [channelText(item.channel), momentText(item.at)]
  if (item.channel !== 'profile') parts.push(counted(item.messages, 'message'), `${item.newMessages.toLocaleString('en-GB')} new`)
  if (item.conversations > 1) parts.push(counted(item.conversations, 'conversation'))
  return parts.filter(Boolean).join(' · ')
}

export function ImportList({ imports, open, people }: {
  imports: ImportItem[]
  open: { id: string; page: number; rows: ArchivedConversation[]; total: number } | null
  people: PersonChoice[]
}) {
  return (
    <section aria-label="Imports" className="mt-8">
      <h2 className="text-xl font-bold f-display text-foreground">Imports</h2>
      {imports.length === 0 && <p className="mt-3 text-sm f-body text-foreground/45">No imports yet.</p>}
      <ul className="mt-3 grid gap-3">
        {imports.map((item) => {
          const shown = open?.id === item.id ? open : null
          const status = statusText(item)
          return (
            <li key={item.id} className={`p-4 ${CARD}`}>
              <p className="font-semibold f-body text-primary break-words">{item.fileName}</p>
              <p className="mt-0.5 text-xs f-body text-foreground/45">{summary(item)}</p>
              {status != null && <p className="mt-1 text-xs f-body text-[rgba(220,50,50,0.9)] break-words">{status}</p>}
              {item.only != null && <p className="mt-2 text-sm f-body text-primary">{personText(item.only.person)}</p>}
              {item.conversations > 1 && <p className="mt-2 text-sm f-body text-primary">{item.unassigned === 0 ? 'Every conversation has a person' : `${counted(item.unassigned, 'conversation')} without a person`}</p>}
              {item.present === 0 && item.conversations > 0 && item.status !== 'processing' && <p className="mt-2 text-sm f-body text-foreground/45">Nothing of this file is in the archive.</p>}
              {item.present > 0 && (
                <Link
                  href={shown == null ? `/bot-settings/import?import=${item.id}` : '/bot-settings/import'} scroll={false}
                  className="mt-2 inline-block text-xs f-body font-semibold text-primary underline underline-offset-4"
                >
                  {shown == null ? (item.present === 1 ? 'Show the conversation' : 'Show conversations') : 'Hide'}
                </Link>
              )}
              {shown != null && (
                <>
                  <ul className="mt-3 divide-y divide-primary/8 border-t border-primary/8">
                    {shown.rows.map(c => (
                      <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0 flex-1 text-sm f-body text-primary">
                          <p className="font-semibold break-words">{c.title}</p>
                          <p className="text-foreground/55 break-words">
                            {personText(c.person)}{c.matchedBy === 'manual' && ' · assigned by hand'}{c.isGroup && ' · group'}{c.messages > 0 && ` · ${counted(c.messages, 'message')}`}
                          </p>
                        </div>
                        <AssignControl conversationId={c.id} messages={c.messages} people={people} canSkip={c.canSkip} label={c.person == null ? 'Assign to…' : 'Change'} />
                      </li>
                    ))}
                  </ul>
                  <Pager page={shown.page} pages={Math.ceil(shown.total / CONVERSATIONS_PAGE)} href={n => `/bot-settings/import?import=${item.id}&part=${n}`} />
                </>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
