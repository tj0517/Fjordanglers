import { UNASSIGNED_PAGE, type UnassignedConversation } from '@fa/db/archive/screen'
import { EmptyState } from '@/components/ui/states'
import { ROW, ROWS } from '@/components/ui/table'
import { channelText, counted, mediaText } from '@/lib/archive-text'
import { momentText } from '@/lib/guide-text'
import { AssignControl } from './assign-control'
import type { PersonChoice } from './assign-form'
import { Pager } from './pager'

function datesOf({ firstAt, lastAt }: UnassignedConversation): string | null {
  if (firstAt == null || lastAt == null) return null
  const [first, last] = [momentText(firstAt), momentText(lastAt)]
  return first === last ? first : `${first} – ${last}`
}

export function UnassignedList({ rows, total, page, people }: { rows: UnassignedConversation[]; total: number; page: number; people: PersonChoice[] }) {
  return (
    <section aria-label="Conversations without a person" className="flex flex-col gap-4">
      {rows.length === 0 && <EmptyState title="Nothing to assign." />}
      {rows.length > 0 && (
        <ul className={ROWS}>
          {rows.map(c => (
            <li key={c.id} className={ROW}>
              <div className="flex flex-col gap-x-3 lg:flex-row lg:items-baseline lg:justify-between">
                <p className="break-words font-semibold text-primary">{c.title}</p>
                <p className="text-[12.5px] text-muted">
                  {[channelText(c.channel), c.isGroup ? 'group' : null, datesOf(c), c.messages > 0 ? counted(c.messages, 'message') : null].filter(Boolean).join(' · ')}
                </p>
              </div>
              {c.isGroup && c.participants.length > 0 && <p className="break-words text-[12.5px] text-muted">{c.participants.join(', ')}</p>}
              <ul className="flex flex-col gap-1 rounded-control border border-control bg-wash px-3 py-2.5">
                {c.latest.map((m, i) => (
                  <li key={i} className="line-clamp-3 whitespace-pre-line break-words text-primary">
                    {m.author !== '' && <span className="font-semibold">{m.author}: </span>}{[m.body, mediaText(m.media)].filter(t => t !== '').join(' ')}
                  </li>
                ))}
              </ul>
              <div className="mt-1 flex flex-wrap items-start gap-2">
                <AssignControl conversationId={c.id} messages={c.messages} people={people} canSkip={c.canSkip} tone="primary" />
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pages={Math.ceil(total / UNASSIGNED_PAGE)} href={n => `/bot-settings/import?tab=unmatched&page=${n}`} />
    </section>
  )
}
