import { UNASSIGNED_PAGE, type UnassignedConversation } from '@fa/db/archive/screen'
import { CARD } from '@/components/ui/controls'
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
    <section aria-label="Conversations without a person" className="mt-8">
      <h2 className="text-xl font-bold f-display text-foreground">Conversations without a person{total > 0 && ` (${total})`}</h2>
      {rows.length === 0 && <p className="mt-3 text-sm f-body text-foreground/45">Nothing to assign.</p>}
      <ul className="mt-3 grid gap-3">
        {rows.map(c => (
          <li key={c.id} className={`p-4 ${CARD}`}>
            <p className="font-semibold f-body text-primary break-words">{c.title}</p>
            <p className="mt-0.5 text-xs f-body text-foreground/45">
              {[channelText(c.channel), c.isGroup ? 'group' : null, datesOf(c), c.messages > 0 ? counted(c.messages, 'message') : null].filter(Boolean).join(' · ')}
            </p>
            {c.isGroup && c.participants.length > 0 && <p className="mt-0.5 text-xs f-body text-foreground/45 break-words">{c.participants.join(', ')}</p>}
            <ul className="my-3 grid gap-1 border-l-2 border-primary/10 pl-3">
              {c.latest.map((m, i) => (
                <li key={i} className="line-clamp-3 text-sm f-body text-primary/70 break-words whitespace-pre-line">
                  {m.author !== '' && <span className="font-semibold">{m.author}: </span>}{[m.body, mediaText(m.media)].filter(t => t !== '').join(' ')}
                </li>
              ))}
            </ul>
            <AssignControl conversationId={c.id} messages={c.messages} people={people} canSkip={c.canSkip} />
          </li>
        ))}
      </ul>
      <Pager page={page} pages={Math.ceil(total / UNASSIGNED_PAGE)} href={n => `/bot-settings/import?page=${n}`} />
    </section>
  )
}
