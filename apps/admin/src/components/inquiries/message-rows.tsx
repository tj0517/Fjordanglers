'use client'

import { useState } from 'react'
import { MESSAGE_MAX_LENGTH, type ScreenMessage } from '@fa/db/shared/conversation-screens'
import { Button, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { ROW, ROWS } from '@/components/ui/table'
import { dateText } from '@/lib/inquiry-list'

export interface MessageRow extends ScreenMessage { key: number }

interface Props {
  rows:     MessageRow[]
  /** 'YYYY-MM-DD' */
  today:    string
  disabled: boolean
  onChange: (row: MessageRow) => void
  onRemove: (key: number) => void
}

/** What was read, one row a message, to correct before it is saved (FA-A.37). The text is shown as text, never as HTML. */
export function MessageRows({ rows, today, disabled, onChange, onRemove }: Props) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <ol className={ROWS} aria-label="Messages">
      {rows.map(row => (
        <li key={row.key} className={ROW}>
          {open === row.key
            ? <Editor row={row} today={today} onDone={changed => { if (changed != null) onChange(changed); setOpen(null) }} />
            : (
              <>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[12.5px] text-muted">{row.day == null ? <Mark>date unclear</Mark> : `${dateText(row.day, today)}, ${row.time}`}</span>
                  <span className="font-semibold">{row.from === 'client' ? 'Client' : 'Us'}</span>
                  {row.day != null && row.check && <Mark>check date</Mark>}
                  {row.cut && <Mark>cut off</Mark>}
                  <span className="ml-auto flex gap-2">
                    {row.day == null && <Button size="sm" disabled={disabled} onClick={() => setOpen(row.key)}>Set date</Button>}
                    <Button size="sm" disabled={disabled} onClick={() => setOpen(row.key)}>Edit</Button>
                    <Button size="sm" disabled={disabled} onClick={() => onRemove(row.key)}>Remove</Button>
                  </span>
                </div>
                <p className="mt-1 break-words whitespace-pre-wrap">{row.text}</p>
              </>
            )}
        </li>
      ))}
    </ol>
  )
}

const Mark = ({ children }: { children: string }) => <span className="text-[12.5px] font-semibold text-danger">{children}</span>

function Editor({ row, today, onDone }: { row: MessageRow; today: string; onDone: (row: MessageRow | null) => void }) {
  const [draft, setDraft] = useState({ from: row.from, day: row.day ?? '', time: row.time, text: row.text })
  const valid = draft.day !== '' && draft.day <= today && draft.time !== '' && draft.text.trim() !== ''

  function done() {
    const moved = draft.day !== row.day || draft.time !== row.time
    onDone({ ...row, ...draft, text: draft.text.trim(), check: row.check && !moved, cut: row.cut && draft.text.trim() === row.text })
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block min-w-0"><span className={SMALL_LABEL}>From</span>
          <select className={INPUT} value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value === 'us' ? 'us' : 'client' })}>
            <option value="client">Client</option><option value="us">Us</option>
          </select>
        </label>
        <label className="block min-w-0"><span className={SMALL_LABEL}>Date</span>
          <input type="date" className={INPUT} max={today} value={draft.day} onChange={e => setDraft({ ...draft, day: e.target.value })} />
        </label>
        <label className="block min-w-0"><span className={SMALL_LABEL}>Time</span>
          <input type="time" className={INPUT} value={draft.time} onChange={e => setDraft({ ...draft, time: e.target.value.slice(0, 5) })} />
        </label>
      </div>
      <label className="block"><span className={SMALL_LABEL}>Text</span>
        <textarea className={`${INPUT} block min-h-20 lg:min-h-20`} maxLength={MESSAGE_MAX_LENGTH} value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} />
      </label>
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={() => onDone(null)}>Cancel</Button>
        <Button size="sm" tone="primary" disabled={!valid} onClick={done}>Done</Button>
      </div>
    </div>
  )
}
