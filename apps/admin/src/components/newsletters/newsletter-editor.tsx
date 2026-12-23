'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import {
  newBlock, problemsOf, SIGNATURE_NAMES, SIGNATURES, type BlockKind, type NewsletterBlock, type NewsletterDraft, type NewsletterHero,
} from '@fa/db/shared/newsletter/content'
import { saveNewsletterDraft, scheduleNewsletter, sendNewsletter, testNewsletter } from '@/actions/newsletters'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { polishDay, whenText } from '@/lib/newsletters/time'
import { BlockFields, Field } from './block-fields'
import { Dialog } from './dialog'
import { MailFrame } from './mail-frame'
import { PictureField } from './picture-field'

const SAVE_DELAY_MS = 800
const OFFLINE = { ok: false as const, message: 'No connection. Your last change is not saved yet.' }
const NAMES: Record<BlockKind, string> = { text: 'Text', article: 'Article', picture: 'Picture', dark: 'Dark block', numbers: 'Numbers', trip: 'Trip card', button: 'Button' }
const KINDS: BlockKind[] = ['text', 'article', 'picture', 'dark', 'numbers', 'trip', 'button']
const MODES: [NewsletterHero['mode'], string][] = [['photo', 'Photo + title'], ['own', 'My own'], ['none', 'None']]
const people = (count: number) => (count === 1 ? '1 person' : `${count} people`)

function titleOf(block: NewsletterBlock): string {
  switch (block.kind) {
    case 'text': return block.heading || block.text.slice(0, 60)
    case 'picture': return block.caption || block.alt
    case 'numbers': return block.items.map(item => item.value).filter(value => value !== '').join(' · ')
    case 'button': return block.text
    default: return block.title
  }
}

type Mail = { html: string; hash: string }
type Saving = { state: 'saved' | 'saving' } | { state: 'failed'; message: string; stale: boolean }

/** Writing one newsletter: it saves itself, shows the mail beside it, and opens Send only after a test of exactly this version. */
export function NewsletterEditor({ id, initial, initialVersion, initialTestedHash, recipients, storage }: {
  id: string; initial: NewsletterDraft; initialVersion: string; initialTestedHash: string | null; recipients: number; storage: string
}) {
  const router = useRouter()
  const [draft, setDraft] = useState(initial)
  const [saved, setSaved] = useState<NewsletterDraft | null>(null)
  const [saving, setSaving] = useState<Saving>({ state: 'saving' })
  const [mail, setMail] = useState<Mail | null>(null)
  const [noPreview, setNoPreview] = useState(false)
  const [testedHash, setTestedHash] = useState(initialTestedHash)
  const [checked, setChecked] = useState(false)
  const [open, setOpen] = useState<string | null>(initial.content.blocks[0]?.id ?? null)
  const [adding, setAdding] = useState(false)
  const [testing, setTesting] = useState(false)
  const [message, setMessage] = useState<{ tone: 'done' | 'error'; text: string } | null>(null)
  const [confirming, setConfirming] = useState<'send' | 'schedule' | null>(null)
  const version = useRef(initialVersion)
  const running = useRef(false)

  // One save at a time, always of the newest text: a save names the version it was made from.
  const save = useCallback(async (next: NewsletterDraft) => {
    running.current = true
    setSaving({ state: 'saving' })
    const result = await saveNewsletterDraft({ id, version: version.current, draft: next }).catch(() => OFFLINE)
    running.current = false
    if (!result.ok) {
      setSaving({ state: 'failed', message: result.message, stale: 'stale' in result && result.stale === true })
      return
    }
    version.current = result.version
    setMail(now => result.html != null && result.hash != null ? { html: result.html, hash: result.hash } : now)
    setNoPreview(result.html == null)
    setSaved(next)
    setSaving({ state: 'saved' })
  }, [id])

  const upToDate = saved === draft
  const stopped = saving.state === 'failed'
  const busySaving = saving.state === 'saving' && saved != null
  useEffect(() => {
    if (upToDate || stopped || testing) return
    const timer = setTimeout(() => { if (!running.current) void save(draft) }, saved == null ? 0 : SAVE_DELAY_MS)
    return () => clearTimeout(timer)
    // `busySaving` starts the next save when one ends while the person kept writing.
  }, [draft, saved, upToDate, stopped, testing, busySaving, save])

  // A closed tab in the second before a save would lose the last words.
  useEffect(() => {
    if (upToDate) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [upToDate])

  const change = (patch: Partial<NewsletterDraft>) => {
    setMessage(null)
    setSaving(now => (now.state === 'failed' && !now.stale ? { state: 'saved' } : now))
    setDraft(now => ({ ...now, ...patch }))
  }
  const { hero, blocks } = draft.content
  const setHero = (patch: Partial<NewsletterHero>) => change({ content: { hero: { ...hero, ...patch }, blocks } })
  const setBlocks = (next: NewsletterBlock[]) => change({ content: { hero, blocks: next } })
  const move = (index: number, by: number) => {
    const next = [...blocks]
    const [block] = next.splice(index, 1)
    next.splice(index + by, 0, block)
    setBlocks(next)
  }

  const found = problemsOf(draft)
  const problems = checked ? found : {}
  const tested = upToDate && !noPreview && mail != null && mail.hash === testedHash && Object.keys(found).length === 0

  async function test() {
    setChecked(true)
    const first = Object.keys(found)[0]
    if (first != null) {
      const block = /^blocks\.([^.]+)\./.exec(first)?.[1]
      if (block != null) setOpen(block)
      setMessage({ tone: 'error', text: 'Correct the marked fields first.' })
      return
    }
    setTesting(true)
    setMessage(null)
    const result = await testNewsletter({ id }).catch(() => ({ ok: false as const, message: 'No connection. Try again.' }))
    if (result.ok) {
      version.current = result.version
      setTestedHash(result.hash)
      setMessage({ tone: 'done', text: 'Sent to your address. Check it on your phone, then send. The unsubscribe link works only in the real newsletter.' })
    } else setMessage({ tone: 'error', text: result.message })
    setTesting(false)
  }

  const status = message?.tone === 'done' ? message.text
    : tested ? 'This version was tested.'
      : 'Send yourself a test of this version to unlock Send and Schedule.'

  return (
    <>
      <PageHeader
        crumbs={[['Newsletter', '/newsletter'], [draft.subject || 'New newsletter']]} label="Newsletter" title={draft.subject || 'New newsletter'}
        sub={`Draft · ${stopped ? 'not saved' : upToDate ? 'saved' : 'saving…'}`}
        actions={<>
          <Button disabled={testing || !upToDate} onClick={test}>{testing ? 'Sending…' : 'Send test to me'}</Button>
          <Button disabled={testing || !tested} onClick={() => setConfirming('schedule')}>Schedule…</Button>
          <Button tone="accent" disabled={testing || !tested} onClick={() => setConfirming('send')}>Send…</Button>
        </>}
        below={
          <div>
            <p role="status" className="text-[12.5px] text-subtle">{status}</p>
            <ErrorText>{saving.state === 'failed' ? saving.message : message?.tone === 'error' ? message.text : noPreview ? 'Saved, but the preview could not be made. Change something to try again.' : null}</ErrorText>
            {saving.state === 'failed' && <Button size="sm" onClick={() => (saving.stale ? window.location.reload() : void save(draft))}>{saving.stale ? 'Reload' : 'Save again'}</Button>}
          </div>
        }
      />
      <PageBody>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section aria-label="Content" className="min-w-0 space-y-4">
            <div className={`${CARD} space-y-4 p-4 lg:p-5`}>
              <Field label="Subject" max={200} value={draft.subject} problem={problems.subject} onChange={subject => change({ subject })} />
              <Field label="Inbox text" value={draft.inboxText} problem={problems.inboxText} onChange={inboxText => change({ inboxText })} note="The grey line next to the subject in the inbox." />
            </div>

            <div className={`${CARD} space-y-4 p-4 lg:p-5`}>
              <h2 className={SECTION_TITLE}>Top graphic</h2>
              <div className="flex flex-wrap gap-2">
                {MODES.map(([mode, label]) => <Button key={mode} size="sm" tone={hero.mode === mode ? 'pressed' : 'plain'} aria-pressed={hero.mode === mode} onClick={() => setHero({ mode })}>{label}</Button>)}
              </div>
              {hero.mode === 'photo' && (
                <>
                  <PictureField label="Photo under the title" image={hero.photo} use="photo" storage={storage} problem={problems['hero.photo'] ?? null} onChange={photo => setHero({ photo })} />
                  <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
                    <Field label="Small line above" max={60} value={hero.eyebrow} problem={problems['hero.eyebrow']} onChange={eyebrow => setHero({ eyebrow })} />
                    <Field label="Title" max={100} value={hero.title} problem={problems['hero.title']} onChange={title => setHero({ title })} />
                  </div>
                </>
              )}
              {hero.mode === 'own' && (
                <>
                  <PictureField label="Your own top graphic" image={hero.own} use="own" storage={storage} problem={problems['hero.own'] ?? null} onChange={own => setHero({ own })} />
                  <Field label="What is in the graphic" value={hero.ownAlt} problem={problems['hero.ownAlt']} onChange={ownAlt => setHero({ ownAlt })} />
                  <p className="text-[12.5px] text-muted">It goes out exactly as you upload it.</p>
                </>
              )}
              {hero.mode === 'none' && <p className="text-[12.5px] text-muted">Only the logo above the text, as in our other e-mails.</p>}
            </div>

            {blocks.map((block, i) => {
              const name = NAMES[block.kind]
              const wrong = Object.keys(problems).some(key => key.startsWith(`blocks.${block.id}.`))
              const icon = 'flex size-9 flex-none cursor-pointer items-center justify-center text-muted hover:text-primary disabled:cursor-default disabled:opacity-30'
              return (
                <div key={block.id} className={CARD}>
                  <div className="flex items-center gap-1 py-1.5 pl-3 pr-1.5">
                    <button type="button" aria-expanded={open === block.id} onClick={() => setOpen(open === block.id ? null : block.id)} className="min-h-9 min-w-0 flex-1 cursor-pointer truncate px-1.5 text-left text-[13.5px] font-semibold text-primary">
                      {name}{titleOf(block) !== '' && <span className="font-normal text-muted">: {titleOf(block)}</span>}
                      {wrong && <span className="font-normal text-danger"> · needs a correction</span>}
                    </button>
                    <button type="button" className={icon} aria-label={`Move up: ${name}`} title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} aria-hidden /></button>
                    <button type="button" className={icon} aria-label={`Move down: ${name}`} title="Move down" disabled={i === blocks.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} aria-hidden /></button>
                    <button type="button" className={icon} aria-label={`Remove: ${name}`} title="Remove" onClick={() => setBlocks(blocks.filter(other => other.id !== block.id))}><X size={15} aria-hidden /></button>
                  </div>
                  {open === block.id && (
                    <div className="space-y-3 border-t border-line-soft p-4">
                      <BlockFields block={block} storage={storage} problems={problems} onChange={next => setBlocks(blocks.map(other => (other.id === block.id ? next : other)))} />
                    </div>
                  )}
                </div>
              )
            })}
            <ErrorText>{problems.blocks ?? null}</ErrorText>
            {adding ? (
              <div className={`${CARD} flex flex-wrap gap-2 p-3`}>
                {KINDS.map(kind => (
                  <Button key={kind} size="sm" onClick={() => {
                    const block = newBlock(kind, crypto.randomUUID())
                    setBlocks([...blocks, block])
                    setOpen(block.id)
                    setAdding(false)
                  }}>{NAMES[kind]}</Button>
                ))}
              </div>
            ) : <Button onClick={() => setAdding(true)}><Plus size={15} aria-hidden />Add a block</Button>}

            <div className={`${CARD} space-y-3 p-4 lg:p-5`}>
              <span className={SMALL_LABEL}>Signature</span>
              <div className="flex flex-wrap gap-2">
                {SIGNATURES.map(who => <Button key={who} size="sm" tone={draft.signature === who ? 'pressed' : 'plain'} aria-pressed={draft.signature === who} onClick={() => change({ signature: who })}>{SIGNATURE_NAMES[who]}</Button>)}
              </div>
              <p className="text-[12.5px] text-muted">The footer with the logo, the reason, Unsubscribe and the company address is always added.</p>
            </div>
          </section>

          <section aria-label="Preview" className="min-w-0 lg:sticky lg:top-16">
            <MailFrame subject={draft.subject} inboxText={draft.inboxText} html={mail?.html ?? null} />
          </section>
        </div>
      </PageBody>

      {confirming != null && (
        <Confirm
          id={id} kind={confirming} subject={draft.subject} recipients={recipients}
          onClose={() => setConfirming(null)} onDone={() => { router.push('/newsletter'); router.refresh() }}
        />
      )}
    </>
  )
}

function Confirm({ id, kind, subject, recipients, onClose, onDone }: { id: string; kind: 'send' | 'schedule'; subject: string; recipients: number; onClose: () => void; onDone: () => void }) {
  const [now] = useState(() => new Date().toISOString())
  const [day, setDay] = useState(() => polishDay(1))
  const [time, setTime] = useState('09:00')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = kind === 'send'

  async function go() {
    setBusy(true)
    setError(null)
    const lost = { ok: false as const, message: 'The connection was lost, so we do not know if it worked. Look at the list before you try again.' }
    const result = await (send ? sendNewsletter({ id }) : scheduleNewsletter({ id, day, time })).catch(() => lost)
    if (result.ok) onDone()
    else { setError(result.message); setBusy(false) }
  }

  const facts: [string, string][] = [['Subject', subject], ['Goes to', people(recipients)], ['From', 'Tymon from FjordAnglers']]
  if (send) facts.push(['When', `Now: ${whenText(now)} (Polish time)`])
  return (
    <Dialog title={send ? 'Send this newsletter?' : 'Schedule this newsletter?'} busy={busy} onClose={onClose}>
      <dl className="mt-4 divide-y divide-line-soft rounded-card border border-line text-[13.5px]">
        {facts.map(([name, value]) => (
          <div key={name} className="grid grid-cols-[90px_1fr] gap-3 px-4 py-2.5"><dt className="text-muted">{name}</dt><dd className="min-w-0 break-words font-semibold text-primary">{value}</dd></div>
        ))}
      </dl>
      {!send && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="block"><span className={SMALL_LABEL}>Day</span><input type="date" className={INPUT} min={polishDay(0)} value={day} onChange={event => setDay(event.target.value)} /></label>
          <label className="block"><span className={SMALL_LABEL}>Time (Polish time)</span><input type="time" className={INPUT} value={time} onChange={event => setTime(event.target.value)} /></label>
        </div>
      )}
      <p className="mt-3 text-[12.5px] text-muted">
        {send ? 'A sent newsletter cannot be taken back.' : 'It goes out within a few minutes of this time. The list of people is taken fresh at that moment. You can cancel until then.'}
      </p>
      <ErrorText>{error}</ErrorText>
      <div className="mt-5 flex justify-end gap-2">
        <Button disabled={busy} onClick={onClose}>Back</Button>
        <Button tone="accent" disabled={busy || recipients === 0} onClick={go}>{busy ? (send ? 'Sending…' : 'Scheduling…') : send ? `Send to ${people(recipients)}` : 'Schedule'}</Button>
      </div>
    </Dialog>
  )
}
