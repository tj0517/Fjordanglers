'use client'

import { useState, useTransition } from 'react'
import type { NewsletterFooter } from '@fa/db/shared/newsletter/footer'
import { saveFooter } from '@/actions/newsletters'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'

/** The texts under every newsletter, kept in one place. */
export function FooterForm({ initial }: { initial: NewsletterFooter }) {
  const [form, setForm] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, start] = useTransition()
  const set = (patch: Partial<NewsletterFooter>) => { setMessage(null); setForm(now => ({ ...now, ...patch })) }

  const save = () => start(async () => {
    const result = await saveFooter(form).catch(() => ({ ok: false as const, message: 'No connection. Try again.' }))
    if (result.ok) setSaved(form)
    setMessage(result.ok ? { ok: true, text: 'Saved. Drafts need a new test before they can be sent.' } : { ok: false, text: result.message })
  })

  return (
    <section aria-label="Footer">
      <h2 className={`${SECTION_TITLE} mb-2`}>Footer of every newsletter</h2>
      <div className={`${CARD} space-y-4 p-4 lg:p-5`}>
        <p className="text-[12.5px] text-muted">The logo and the unsubscribe link are always there. Only the words can be changed.</p>
        <label className="block"><span className={SMALL_LABEL}>Why they get it</span><input className={INPUT} value={form.footerReason} maxLength={300} onChange={e => set({ footerReason: e.target.value })} /></label>
        <label className="block"><span className={SMALL_LABEL}>Words of the unsubscribe link</span><input className={INPUT} value={form.footerUnsubscribe} maxLength={60} onChange={e => set({ footerUnsubscribe: e.target.value })} /></label>
        <label className="block"><span className={SMALL_LABEL}>Company name and address</span><textarea rows={2} className={`${INPUT} resize-y`} value={form.footerCompany} maxLength={300} onChange={e => set({ footerCompany: e.target.value })} /></label>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={saving || JSON.stringify(form) === JSON.stringify(saved)} onClick={save}>{saving ? 'Saving…' : 'Save footer'}</Button>
          {message?.ok === true && <span role="status" className="text-[12.5px] text-subtle">{message.text}</span>}
        </div>
        <ErrorText>{message?.ok === false ? message.text : null}</ErrorText>
      </div>
    </section>
  )
}
