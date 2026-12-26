import { Link } from '@/components/ui/link'
import { CONVERSATIONS_PAGE, type ArchivedConversation, type ArchivedPerson, type ImportItem } from '@fa/db/archive/screen'
import { CARD } from '@/components/ui/controls'
import { EmptyState } from '@/components/ui/states'
import { channelText, counted } from '@/lib/archive-text'
import { momentText } from '@/lib/guide-text'
import { AssignControl } from './assign-control'
import type { PersonChoice } from './assign-form'
import { Pager } from './pager'

const LIST = '/bot-settings/import?tab=imports'
const COLUMNS = 'lg:grid-cols-[28fr_11fr_13fr_16fr_18fr_14fr]'

const personText = (person: ArchivedPerson | null) => (person == null ? 'No person' : `${person.name} (${person.kind})`)

function statusText(item: ImportItem): string | null {
  if (item.status === 'processing') return 'Saving now…'
  if (item.status === 'failed' && item.failures.length === 0) return 'Stopped before the end. Upload the file again: nothing will be doubled.'
  return item.failures.length === 0 ? null : `Not imported: ${item.failures.join(', ')}`
}

/** The messages of the file and the new ones among them; a guide profile has none. */
function Messages({ item }: { item: ImportItem }) {
  const profile = item.channel === 'profile'
  const conversations = item.conversations > 1 ? counted(item.conversations, 'conversation') : null
  return (
    <>
      {!profile && (
        <span>
          {item.messages.toLocaleString('en-GB')}<span className="lg:hidden"> {item.messages === 1 ? 'message' : 'messages'}</span> · {item.newMessages.toLocaleString('en-GB')} new
        </span>
      )}
      {conversations != null && <span className="lg:block">{!profile && <span className="lg:hidden">· </span>}{conversations}</span>}
    </>
  )
}

export function ImportList({ imports, open, people }: {
  imports: ImportItem[]
  open: { id: string; page: number; rows: ArchivedConversation[]; total: number } | null
  people: PersonChoice[]
}) {
  return (
    <section aria-label="Imports">
      {imports.length === 0 && <EmptyState title="No imports yet." />}
      {imports.length > 0 && (
        <div className={`overflow-hidden text-[13.5px] ${CARD}`}>
          <div aria-hidden className={`hidden h-[34px] items-center border-b border-line bg-background text-xs font-medium text-muted lg:grid ${COLUMNS}`}>
            <span className="px-4">File</span><span className="px-4">Channel</span><span className="px-4">Date</span><span className="px-4 text-right">Messages</span><span className="px-4">Person</span>
          </div>
          <ul className="divide-y divide-line-soft">
            {imports.map((item) => {
              const shown = open?.id === item.id ? open : null
              const status = statusText(item)
              return (
                <li key={item.id}>
                  <div className={`flex flex-col gap-1 px-4 py-3 lg:grid lg:items-start lg:gap-0 lg:px-0 lg:py-2.5 ${COLUMNS}`}>
                    <p className="break-words font-semibold text-primary lg:px-4">{item.fileName}</p>
                    <div className="flex flex-wrap gap-x-1 text-[12.5px] text-muted lg:contents lg:text-[13.5px] lg:text-primary">
                      <span className="lg:px-4">{channelText(item.channel)}<span className="lg:hidden"> ·</span></span>
                      <span className="lg:px-4">{momentText(item.at)}{item.channel !== 'profile' && <span className="lg:hidden"> ·</span>}</span>
                      <span className="flex flex-wrap gap-x-1 lg:block lg:px-4 lg:text-right"><Messages item={item} /></span>
                    </div>
                    <div className="empty:hidden lg:px-4 lg:empty:block">
                      {item.only != null && <p>{personText(item.only.person)}</p>}
                      {item.conversations > 1 && <p>{item.unassigned === 0 ? 'Every conversation has a person' : `${counted(item.unassigned, 'conversation')} without a person`}</p>}
                      {item.present === 0 && item.conversations > 0 && item.status !== 'processing' && <p className="text-muted">Nothing of this file is in the archive.</p>}
                    </div>
                    <div className="empty:hidden lg:px-4 lg:text-right lg:empty:block">
                      {item.present > 0 && (
                        <Link
                          href={shown == null ? `${LIST}&import=${item.id}` : LIST} scroll={false}
                          className="inline-flex min-h-11 items-center text-primary underline underline-offset-4 lg:min-h-0"
                        >
                          {shown == null ? (item.present === 1 ? 'Show the conversation' : 'Show conversations') : 'Hide'}
                        </Link>
                      )}
                    </div>
                  </div>
                  {status != null && <p className="break-words px-4 pb-2.5 text-[12.5px] text-danger">{status}</p>}
                  {shown != null && (
                    <div className="border-t border-line-soft bg-wash px-4 py-1">
                      <ul className="divide-y divide-line">
                        {shown.rows.map(c => (
                          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                            <div className="min-w-0 flex-1 text-primary">
                              <p className="break-words font-semibold">{c.title}</p>
                              <p className="break-words text-muted">
                                {personText(c.person)}{c.matchedBy === 'manual' && ' · assigned by hand'}{c.isGroup && ' · group'}{c.messages > 0 && ` · ${counted(c.messages, 'message')}`}
                              </p>
                            </div>
                            <AssignControl conversationId={c.id} messages={c.messages} people={people} canSkip={c.canSkip} label={c.person == null ? 'Assign to…' : 'Change'} />
                          </li>
                        ))}
                      </ul>
                      <div className="pb-2 empty:hidden">
                        <Pager page={shown.page} pages={Math.ceil(shown.total / CONVERSATIONS_PAGE)} href={n => `${LIST}&import=${item.id}&part=${n}`} />
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
