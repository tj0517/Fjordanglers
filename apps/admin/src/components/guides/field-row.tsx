'use client'

import { useState } from 'react'
import { fieldValueToText } from '@fa/db/shared/guides/field-text'
import { GUIDE_FIELDS, type GuideField, type GuideFieldKey } from '@fa/db/shared/guides/fields'
import { addField, decideField } from '@/actions/guides'
import { FIELD_LABELS, MONTHS, optionText, valueText } from '@/lib/guide-text'
import type { FieldView } from '@/lib/guide-view'
import { STALE } from '@/lib/save-result'
import { useSave } from '@/lib/use-save'
import { Source } from './source'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'

/**
 * `valueId`: the value being corrected, null = typed into an empty field. `warned`: the person was told
 * that somebody else decided meanwhile, so the next save goes on top of what is confirmed now.
 */
interface Draft { valueId: string | null; text: string; warned: boolean }

/** One field of the catalog: what is confirmed, what waits, and the editor. */
export function FieldRow({ guideId, field }: { guideId: string; field: FieldView }) {
  const { key, confirmed, proposed } = field
  const label = FIELD_LABELS[key]
  const [editing, setEditing] = useState<Draft | null>(null)
  const { run, error, setError, pending } = useSave()

  function decide(valueId: string, decision: { kind: 'confirm' | 'reject' | 'withdraw' }) {
    run(() => decideField({ guideId, key, valueId, decision }), () => {})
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
      () => current == null
        ? addField({ guideId, key, text })
        : decideField({ guideId, key, valueId: current, decision: { kind: 'correct', text } }),
      (result) => {
        if (result.ok) setEditing(null)
        else if (result.reason === 'stale') setEditing({ ...draft, warned: true })
      },
    )
  }

  const edit = (valueId: string | null, text: string) => { setError(null); setEditing({ valueId, text, warned: false }) }
  const empty = confirmed == null && proposed.length === 0

  return (
    <div data-field={key} className="px-4 py-3 lg:grid lg:grid-cols-[12rem_1fr] lg:gap-6 lg:px-5">
      <p className="text-sm f-body text-foreground/55">{label}</p>
      <div className="mt-1 min-w-0 lg:mt-0">
        {confirmed != null && (
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <p className="text-sm f-body text-foreground whitespace-pre-wrap break-words">{valueText(key, confirmed.value)}</p>
              <p className="text-xs f-body text-foreground/45">✓ confirmed ({confirmed.decided})</p>
            </div>
            <div className="flex gap-2">
              <Button disabled={pending || editing != null} onClick={() => edit(confirmed.id, fieldValueToText(confirmed.value))}>Correct</Button>
              <Button disabled={pending} onClick={() => decide(confirmed.id, { kind: 'withdraw' })}>Withdraw</Button>
            </div>
          </div>
        )}

        {proposed.length > 0 && (
          <div className={`grid gap-2 ${confirmed != null ? 'mt-3' : ''} ${proposed.length > 1 ? 'sm:grid-cols-2' : ''}`}>
            {proposed.map(p => (
              <div key={p.id} data-proposal className="min-w-0 rounded-xl border border-accent/35 bg-accent/5 px-3 py-2.5">
                <p className="text-sm f-body text-foreground whitespace-pre-wrap break-words">{valueText(key, p.value)}</p>
                <Source source={p.source} />
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button tone="primary" disabled={pending} onClick={() => decide(p.id, { kind: 'confirm' })}>Confirm</Button>
                  <Button disabled={pending || editing != null} onClick={() => edit(p.id, fieldValueToText(p.value))}>Correct</Button>
                  <Button disabled={pending} onClick={() => decide(p.id, { kind: 'reject' })}>Reject</Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {empty && editing == null && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm f-body text-foreground/30">—</span>
            <Button disabled={pending} onClick={() => edit(null, '')}>Add</Button>
          </div>
        )}

        {editing != null && (
          <form className={empty ? '' : 'mt-3'} onSubmit={(e) => { e.preventDefault(); save(editing) }}>
            <Editor fieldKey={key} label={label} text={editing.text} disabled={pending} onChange={text => setEditing({ ...editing, text })} />
            <div className="mt-2 flex gap-2">
              <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
              <Button disabled={pending} onClick={() => { setError(null); setEditing(null) }}>Cancel</Button>
            </div>
          </form>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </div>
  )
}

interface EditorProps { fieldKey: GuideFieldKey; label: string; text: string; disabled: boolean; onChange: (text: string) => void }

function Editor({ fieldKey, label, text, disabled, onChange }: EditorProps) {
  const field: GuideField = GUIDE_FIELDS[fieldKey]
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
  const rows = list || GUIDE_FIELDS[fieldKey].kind === 'descriptive' ? 4 : 2
  return <textarea {...common} rows={rows} placeholder={list ? 'One per line' : undefined} value={text} onChange={e => onChange(e.target.value)} />
}
