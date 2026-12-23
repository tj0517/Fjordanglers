'use client'

import { useState } from 'react'
import { factValueToText, type FactField } from '@fa/db/shared/facts/field'
import { GUIDE_FIELDS } from '@fa/db/shared/guides/fields'
import { addField, decideField } from '@/actions/guides'
import { FIELD_LABELS, MONTHS, optionText, valueText } from '@/lib/guide-text'
import type { FieldView } from '@/lib/guide-view'
import { STALE, type SaveResult } from '@/lib/save-result'
import { useSave } from '@/lib/use-save'
import { FIELD_GRID } from './field-grid'
import { Source } from './source'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'

/**
 * `valueId`: the value being corrected, null = typed into an empty field. `warned`: the person was told
 * that somebody else decided meanwhile, so the next save goes on top of what is confirmed now.
 */
interface Draft { valueId: string | null; text: string; warned: boolean }

type Decision = { kind: 'confirm' | 'reject' | 'withdraw' } | { kind: 'correct'; text: string }

interface FactRowProps {
  field:    FieldView<string>
  label:    string
  type:     FactField
  /** Shown in grey while the field has no confirmed value of its own (FA-A.17: a place shows its country's). */
  inherited?: { text: string; from: string } | null
  onAdd:    (text: string) => Promise<SaveResult>
  onDecide: (valueId: string, decision: Decision) => Promise<SaveResult>
}

/** One field of a guide. */
export function FieldRow({ guideId, field }: { guideId: string; field: FieldView }) {
  const { key } = field
  return (
    <FactRow
      field={field} label={FIELD_LABELS[key]} type={GUIDE_FIELDS[key]}
      onAdd={text => addField({ guideId, key, text })}
      onDecide={(valueId, decision) => decideField({ guideId, key, valueId, decision })}
    />
  )
}

/** One field of a catalogue: what is confirmed, what waits, and the editor. */
export function FactRow({ field, label, type, inherited = null, onAdd, onDecide }: FactRowProps) {
  const { key, confirmed, proposed } = field
  const [editing, setEditing] = useState<Draft | null>(null)
  const { run, error, setError, pending } = useSave()

  function decide(valueId: string, decision: Decision) {
    run(() => onDecide(valueId, decision), () => {})
  }

  function save(draft: Draft) {
    const { valueId, text } = draft
    const target = [confirmed, ...proposed].find(v => v?.id === valueId)?.id
    const moved = valueId == null ? confirmed != null : target == null
    if (moved && !draft.warned) {
      setError(STALE)
      return setEditing({ ...draft, warned: true })
    }
    const current = target ?? confirmed?.id
    run(
      () => (current == null ? onAdd(text) : onDecide(current, { kind: 'correct', text })),
      (result) => {
        if (result.ok) setEditing(null)
        else if (result.reason === 'stale') setEditing({ ...draft, warned: true })
      },
    )
  }

  const edit = (valueId: string | null, text: string) => { setError(null); setEditing({ valueId, text, warned: false }) }
  const empty = confirmed == null && proposed.length === 0
  const fallback = confirmed == null ? inherited : null

  return (
    <div data-field={key} className={FIELD_GRID}>
      <p className="min-w-0 text-[12.5px] text-muted lg:text-[13.5px]">{label}</p>
      <div className={`col-span-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1 ${empty && fallback == null && editing == null && error == null ? 'max-lg:hidden' : ''}`}>
        {confirmed != null && (
          <>
            <p className="whitespace-pre-wrap break-words">{valueText(type, confirmed.value)}</p>
            <p className="text-[12.5px] text-muted">✓ confirmed ({confirmed.decided})</p>
          </>
        )}

        {fallback != null && (
          <div data-inherited className="text-muted">
            <p className="whitespace-pre-wrap break-words">{fallback.text}</p>
            <p className="text-[12.5px]">from {fallback.from}</p>
          </div>
        )}

        {proposed.length > 0 && (
          <div className={`grid gap-2 ${confirmed != null || fallback != null ? 'mt-3' : ''} ${proposed.length > 1 ? 'sm:grid-cols-2' : ''}`}>
            {proposed.map(p => (
              <div key={p.id} data-proposal className="min-w-0 rounded-control border border-control bg-wash px-3 py-2.5">
                <p className="whitespace-pre-wrap break-words font-semibold">{valueText(type, p.value)}</p>
                <Source source={p.source} />
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" tone="primary" disabled={pending} onClick={() => decide(p.id, { kind: 'confirm' })}>Confirm</Button>
                  <Button size="sm" disabled={pending || editing != null} onClick={() => edit(p.id, factValueToText(p.value))}>Correct</Button>
                  <Button size="sm" disabled={pending} onClick={() => decide(p.id, { kind: 'reject' })}>Reject</Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {empty && fallback == null && editing == null && <span className="text-muted max-lg:hidden">—</span>}

        {editing != null && (
          <form className={empty && fallback == null ? '' : 'mt-3'} onSubmit={(e) => { e.preventDefault(); save(editing) }}>
            <Editor field={type} label={label} text={editing.text} disabled={pending} onChange={text => setEditing({ ...editing, text })} />
            <div className="mt-2 flex gap-2">
              <Button size="sm" tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
              <Button size="sm" disabled={pending} onClick={() => { setError(null); setEditing(null) }}>Cancel</Button>
            </div>
          </form>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
      {confirmed != null && (
        <div className="col-span-2 flex flex-wrap gap-2 lg:col-span-1 lg:col-start-3 lg:row-start-1">
          <Button size="sm" disabled={pending || editing != null} onClick={() => edit(confirmed.id, factValueToText(confirmed.value))}>Correct</Button>
          <Button size="sm" disabled={pending} onClick={() => decide(confirmed.id, { kind: 'withdraw' })}>Withdraw</Button>
        </div>
      )}
      {empty && editing == null && (
        <div className="col-start-2 row-start-1 lg:col-start-3">
          <Button size="sm" disabled={pending} onClick={() => edit(null, '')}>Add</Button>
        </div>
      )}
    </div>
  )
}

interface EditorProps { field: FactField; label: string; text: string; disabled: boolean; onChange: (text: string) => void }

function Editor({ field, label, text, disabled, onChange }: EditorProps) {
  const common = { 'aria-label': label, disabled, className: INPUT }

  if (field.type === 'choice') {
    return (
      <select {...common} value={text} onChange={e => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {field.options.map(o => <option key={o} value={o}>{optionText(o)}</option>)}
      </select>
    )
  }
  if (field.type === 'number') return <input {...common} inputMode="numeric" value={text} onChange={e => onChange(e.target.value)} />
  if (field.type === 'date') {
    if (field.precision === 'day') return <input {...common} type="date" value={text} onChange={e => onChange(e.target.value)} />
    const [month = '', day = ''] = text.split('-')
    const join = (m: string, d: string) => onChange(m === '' && d === '' ? '' : `${m}-${d}`)
    return (
      <div className="flex gap-2">
        <select {...common} aria-label={`${label}: day`} value={day} onChange={e => join(month, e.target.value)}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map(d => <option key={d} value={d}>{Number(d)}</option>)}
        </select>
        <select {...common} aria-label={`${label}: month`} value={month} onChange={e => join(e.target.value, day)}>
          <option value="">Month</option>
          {MONTHS.map((name, i) => <option key={name} value={String(i + 1).padStart(2, '0')}>{name}</option>)}
        </select>
      </div>
    )
  }
  const list = field.type === 'list'
  const rows = list || field.kind === 'descriptive' ? 4 : 2
  return <textarea {...common} rows={rows} placeholder={list ? 'One per line' : undefined} value={text} onChange={e => onChange(e.target.value)} />
}
