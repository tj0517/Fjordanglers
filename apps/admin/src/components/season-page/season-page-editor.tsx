'use client'

import { useState, useTransition } from 'react'
import { SEASON_PAGE_GROUPS, type SeasonPageErrors, type SeasonPageKey } from '@fa/db/shared/season-page/texts'
import { saveSeasonPageTexts, type SeasonPageSaveResult } from '@/actions/season-page'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'

type Form = Record<SeasonPageKey, string>

/** Every text of /2027 in the order of the page, and the switch that puts it on the site. */
export function SeasonPageEditor({ initial, initialVisible }: { initial: Form; initialVisible: boolean }) {
  const [form, setForm] = useState(initial)
  const [visible, setVisible] = useState(initialVisible)
  const [saved, setSaved] = useState(JSON.stringify([initial, initialVisible]))
  const [errors, setErrors] = useState<SeasonPageErrors>({})
  const [message, setMessage] = useState<{ tone: 'error' | 'done'; text: string } | null>(null)
  const [saving, startSaving] = useTransition()
  const dirty = JSON.stringify([form, visible]) !== saved

  function save() {
    setMessage(null)
    startSaving(async () => {
      const result: SeasonPageSaveResult = await saveSeasonPageTexts({ texts: form, visible }).catch(() => ({ ok: false as const, message: 'No connection. Try again.', errors: {} }))
      setErrors(result.ok ? {} : result.errors)
      if (!result.ok) return setMessage({ tone: 'error', text: result.message })
      setSaved(JSON.stringify([form, visible]))
      setMessage({ tone: 'done', text: visible ? 'Saved. The page shows it now.' : 'Saved. The page is off.' })
    })
  }

  return (
    <div className="space-y-4">
      {SEASON_PAGE_GROUPS.map(group => (
        <fieldset key={group.title} className={`${CARD} grid gap-4 p-4 sm:grid-cols-2 lg:p-5`}>
          <legend className="sr-only">{group.title}</legend>
          <h2 className={`${SECTION_TITLE} sm:col-span-2`} aria-hidden="true">{group.title}</h2>
          {group.fields.map(field => {
            const props = {
              className: INPUT, value: form[field.key], 'aria-invalid': errors[field.key] != null,
              onChange: (event: { target: { value: string } }) => { setMessage(null); setForm(f => ({ ...f, [field.key]: event.target.value })) },
            }
            return (
              <label key={field.key} className={`block ${'rows' in field && field.rows > 2 ? 'sm:col-span-2' : ''}`}>
                <span className={SMALL_LABEL}>{field.label}</span>
                {'rows' in field ? <textarea {...props} className={`${INPUT} resize-y`} rows={field.rows} /> : <input {...props} />}
                {'hint' in field && <span className="mt-1.5 block text-[12.5px] text-muted">{field.hint}</span>}
                <ErrorText>{errors[field.key] ?? null}</ErrorText>
              </label>
            )
          })}
        </fieldset>
      ))}
      <div className={`${CARD} sticky bottom-3 flex flex-wrap items-center gap-3 p-4`}>
        <label className="flex min-h-11 items-center gap-2 text-[13.5px] text-primary lg:min-h-0">
          <input type="checkbox" className="accent-primary" checked={visible} onChange={event => { setMessage(null); setVisible(event.target.checked) }} />
          The page is on the site
        </label>
        <Button tone="accent" disabled={saving || !dirty} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
        {dirty && !saving && <span className="text-[12.5px] text-muted">Not saved yet</span>}
        {message?.tone === 'done' && <span role="status" className="text-[12.5px] text-subtle">{message.text}</span>}
        <ErrorText>{message?.tone === 'error' ? message.text : null}</ErrorText>
      </div>
    </div>
  )
}
