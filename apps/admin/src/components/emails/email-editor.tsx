'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { EMAIL_SAMPLE_CASES, EMAIL_SAMPLE_LABELS, type EmailSampleCase } from '@fa/db/shared/email-templates/preview'
import type { EmailTemplateForm, EmailTemplateFormErrors, EmailTemplateKey } from '@fa/db/shared/email-templates/templates'
import type { EmailVariable } from '@fa/db/shared/email-templates/variables'
import { previewEmail, saveEmailTexts, sendTestToMe, type EmailPreviewResult } from '@/actions/emails'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'

const PREVIEW_DELAY_MS = 600
const UNREACHABLE = { ok: false as const, message: 'No connection. Try again.', errors: {} }

type Shown = { subject: string; html: string }

/** The texts of one client mail, the mail they make, and a test send of it. */
export function EmailEditor({ templateKey, initial, variables, subjectNote }: {
  templateKey: EmailTemplateKey
  initial:     EmailTemplateForm
  variables:   readonly EmailVariable[]
  subjectNote: string | null
}) {
  const router = useRouter()
  const [form, setForm] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [sample, setSample] = useState<EmailSampleCase>('iceland')
  const [errors, setErrors] = useState<EmailTemplateFormErrors>({})
  const [message, setMessage] = useState<{ tone: 'error' | 'done'; text: string } | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const [previewNote, setPreviewNote] = useState<string | null>(null)
  const [saving, startSaving] = useTransition()
  const [sending, startSending] = useTransition()
  const latest = useRef(0)

  const dirty = JSON.stringify(form) !== JSON.stringify(saved)

  // The preview follows the form: asked for a moment after the last key, and only the newest answer is shown.
  useEffect(() => {
    const turn = ++latest.current
    const timer = setTimeout(async () => {
      const result: EmailPreviewResult = await previewEmail({ key: templateKey, sample, form }).catch(() => UNREACHABLE)
      if (turn !== latest.current) return
      if (result.ok) {
        setShown({ subject: result.subject, html: result.html })
        setPreviewNote(null)
        setErrors({})
      } else {
        setPreviewNote(result.message)
        setErrors(result.errors)
      }
    }, turn === 1 ? 0 : PREVIEW_DELAY_MS)
    return () => clearTimeout(timer)
  }, [form, sample, templateKey])

  const set = (patch: Partial<EmailTemplateForm>) => { setMessage(null); setForm(f => ({ ...f, ...patch })) }
  const steps = form.steps
  const setStep = (index: number, patch: { title?: string; text?: string }) => {
    if (steps == null) return
    set({ steps: { ...steps, items: steps.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) } })
  }

  function save() {
    setMessage(null)
    startSaving(async () => {
      const result = await saveEmailTexts({ key: templateKey, form }).catch(() => UNREACHABLE)
      if (result.ok) {
        setSaved(form)
        setErrors({})
        setMessage({ tone: 'done', text: 'Saved. The next e-mail goes out with these texts.' })
        router.refresh()
      } else {
        setErrors(result.errors)
        setMessage({ tone: 'error', text: result.message })
      }
    })
  }

  function sendTest() {
    setMessage(null)
    startSending(async () => {
      const result = await sendTestToMe({ key: templateKey, sample, form }).catch(() => UNREACHABLE)
      if (result.ok) setMessage({ tone: 'done', text: 'Sent to your address, as shown in the preview.' })
      else {
        setErrors(result.errors)
        setMessage({ tone: 'error', text: result.message })
      }
    })
  }

  const line = (field: keyof EmailTemplateForm & string, label: string, note?: string | null) => (
    <label className="block">
      <span className={SMALL_LABEL}>{label}</span>
      <input className={INPUT} value={(form[field] as string | null) ?? ''} onChange={e => set({ [field]: e.target.value })} aria-invalid={errors[field] != null} />
      {note != null && <span className="mt-1 block text-xs f-body text-foreground/45">{note}</span>}
      <ErrorText>{errors[field] ?? null}</ErrorText>
    </label>
  )
  const block = (field: 'intro' | 'outro' | 'signature', label: string, rows: number, note?: string) => (
    <label className="block">
      <span className={SMALL_LABEL}>{label}</span>
      <textarea className={`${INPUT} resize-y`} rows={rows} value={form[field]} onChange={e => set({ [field]: e.target.value })} aria-invalid={errors[field] != null} />
      {note != null && <span className="mt-1 block text-xs f-body text-foreground/45">{note}</span>}
      <ErrorText>{errors[field] ?? null}</ErrorText>
    </label>
  )

  return (
    <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <section aria-label="Texts" className={`${CARD} space-y-4 p-4 lg:p-5`}>
        <p className="text-xs f-body text-foreground/55">
          Variables you can use here: {variables.map(v => `{${v}}`).join(' ')}. A variable with no value for a client is left out.
        </p>
        {line('subject', 'Subject', subjectNote)}
        {line('preheader', 'Preview line', 'The grey line next to the subject in the inbox.')}
        {line('eyebrow', 'Label above the heading')}
        {line('heading', 'Heading')}
        {block('intro', 'Text above the card', 6)}
        {steps != null && (
          <fieldset className="space-y-3 rounded-xl border border-primary/8 p-3">
            <legend className={`${SMALL_LABEL} px-1`}>Steps</legend>
            <label className="block">
              <span className={SMALL_LABEL}>Label above the steps</span>
              <input className={INPUT} value={steps.eyebrow} onChange={e => set({ steps: { ...steps, eyebrow: e.target.value } })} />
              <ErrorText>{errors['steps.eyebrow'] ?? null}</ErrorText>
            </label>
            <label className="block">
              <span className={SMALL_LABEL}>Title of the steps</span>
              <input className={INPUT} value={steps.title} onChange={e => set({ steps: { ...steps, title: e.target.value } })} />
              <ErrorText>{errors['steps.title'] ?? null}</ErrorText>
            </label>
            {steps.items.map((item, i) => (
              <div key={i} className="space-y-2">
                <label className="block">
                  <span className={SMALL_LABEL}>Step {i + 1}</span>
                  <input className={INPUT} value={item.title} onChange={e => setStep(i, { title: e.target.value })} aria-label={`Step ${i + 1} title`} />
                  <ErrorText>{errors[`steps.items.${i}.title`] ?? null}</ErrorText>
                </label>
                <textarea className={`${INPUT} resize-y`} rows={2} value={item.text} onChange={e => setStep(i, { text: e.target.value })} aria-label={`Step ${i + 1} text`} />
                <ErrorText>{errors[`steps.items.${i}.text`] ?? null}</ErrorText>
              </div>
            ))}
            <ErrorText>{errors.steps ?? null}</ErrorText>
          </fieldset>
        )}
        {form.ctaLabel != null && line('ctaLabel', 'Button')}
        {block('outro', 'Text at the end', 4)}
        {block('signature', 'Signature', 2)}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button tone="primary" disabled={saving || !dirty} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
          <Button disabled={sending} onClick={sendTest}>{sending ? 'Sending…' : 'Send test to me'}</Button>
          {dirty && !saving && <span className="text-xs f-body text-foreground/45">Not saved yet</span>}
        </div>
        {message?.tone === 'done' && <p role="status" className="text-xs f-body text-foreground/70">{message.text}</p>}
        <ErrorText>{message?.tone === 'error' ? message.text : errors.form ?? null}</ErrorText>
      </section>

      <section aria-label="Preview" className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`${SMALL_LABEL} mb-0`}>Example client</span>
          {EMAIL_SAMPLE_CASES.map(option => (
            <Button key={option} tone={option === sample ? 'primary' : 'plain'} aria-pressed={option === sample} onClick={() => setSample(option)}>
              {EMAIL_SAMPLE_LABELS[option]}
            </Button>
          ))}
        </div>
        {previewNote != null && <ErrorText>{previewNote}</ErrorText>}
        {shown != null && (
          <div className={`mt-3 overflow-hidden ${CARD}`}>
            <p className="border-b border-primary/8 px-4 py-2.5 text-sm f-body text-foreground break-words">
              <span className="text-foreground/45">Subject: </span>{shown.subject}
            </p>
            {/* The mail is only shown: no scripts, no forms, no navigation out of the frame. */}
            <iframe title="E-mail preview" sandbox="" srcDoc={shown.html} className="block h-[900px] w-full bg-white" />
          </div>
        )}
        {shown == null && previewNote == null && <p className="mt-3 text-sm f-body text-foreground/45">Loading the preview…</p>}
      </section>
    </div>
  )
}
