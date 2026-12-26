'use client'

import Image from 'next/image'
import { Link } from '@/components/ui/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import {
  cancelNewsletter, copyNewsletter, deleteNewsletterDraft, reopenFailedNewsletter, startNewsletter, type Done, type Made,
} from '@/actions/newsletters'
import { Button, buttonClass, ErrorText, SECTION_TITLE } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { ROWS } from '@/components/ui/table'
import { Dialog } from './dialog'

export type PostChoice = { slug: string; title: string; image: string; date: string }
export type NewsletterItem = {
  id: string; title: string; meta: string; group: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed'
  /** Failed before Resend was asked: it can be opened as a draft again. */
  canReopen: boolean
  failure: string | null
}

const GROUPS: { group: NewsletterItem['group']; title: string }[] = [
  { group: 'sending', title: 'Being sent' }, { group: 'failed', title: 'Not sent' },
  { group: 'draft', title: 'Drafts' }, { group: 'scheduled', title: 'Scheduled' }, { group: 'sent', title: 'Sent' },
]
const people = (count: number) => (count === 1 ? '1 person' : `${count} people`)
const OFFLINE = { ok: false as const, message: 'No connection. Try again.' }

/** Every newsletter, by where it is on its way, and the start of a new one. */
export function NewsletterList({ recipients, items, posts, children }: { recipients: number; items: NewsletterItem[]; posts: PostChoice[]; children: ReactNode }) {
  const router = useRouter()
  const [picking, setPicking] = useState(false)
  const [removing, setRemoving] = useState<NewsletterItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()

  /** One thing at a time; a new draft opens, anything else shows the list as it is now. */
  function run(action: () => Promise<Done | Made>) {
    setError(null)
    start(async () => {
      const result = await action().catch(() => OFFLINE)
      if (!result.ok) setError(result.message)
      else if ('id' in result) { router.push(`/newsletter/${result.id}`); return }
      setPicking(false)
      setRemoving(null)
      router.refresh()
    })
  }

  const actions = (item: NewsletterItem) => {
    const open = (label: string) => <Link href={`/newsletter/${item.id}`} className={buttonClass('plain', 'sm')}>{label}</Link>
    const copy = (label: string) => <Button size="sm" disabled={busy} onClick={() => run(() => copyNewsletter({ id: item.id }))}>{label}</Button>
    switch (item.group) {
      case 'draft': return <>{open('Open')}{copy('Copy')}<Button size="sm" tone="danger" disabled={busy} onClick={() => setRemoving(item)}>Delete</Button></>
      case 'scheduled': return <>{open('Preview')}<Button size="sm" disabled={busy} onClick={() => run(() => cancelNewsletter({ id: item.id }))}>Cancel</Button></>
      case 'failed': return <>{open('Preview')}{item.canReopen && <Button size="sm" disabled={busy} onClick={() => run(() => reopenFailedNewsletter({ id: item.id }))}>Open as a draft again</Button>}{copy('Copy as new draft')}</>
      case 'sending': return open('Preview')
      case 'sent': return <>{open('Preview')}{copy('Copy as new draft')}</>
    }
  }

  return (
    <>
      <PageHeader
        crumbs={[['Newsletter']]} label="FjordAnglers Admin" title="Newsletter"
        sub={<><strong className="text-primary">{people(recipients)}</strong> {recipients === 1 ? 'gets' : 'get'} the next newsletter: everyone with a confirmed sign-up. A ticked box in an inquiry form counts at once.</>}
        actions={<Button tone="accent" disabled={busy} onClick={() => { setError(null); setPicking(true) }}><Plus size={15} aria-hidden />New newsletter</Button>}
        below={error != null && !picking && removing == null ? <ErrorText>{error}</ErrorText> : undefined}
      />
      <PageBody>
        {items.length === 0 && <EmptyState title="No newsletters yet." text="Start the first one from a blog post." />}
        {GROUPS.map(({ group, title }) => {
          const inGroup = items.filter(item => item.group === group)
          return inGroup.length === 0 ? null : (
            <section key={group} aria-label={title}>
              <h2 className={`${SECTION_TITLE} mb-2`}>{title}</h2>
              <ul className={ROWS}>
                {inGroup.map(item => (
                  <li key={item.id} className="flex flex-col gap-2 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
                    <Link href={`/newsletter/${item.id}`} className="min-w-0">
                      <span className="block break-words font-semibold text-primary">{item.title}</span>
                      <span className="block text-[12.5px] text-muted">{item.meta}</span>
                      {item.failure != null && <span className="block text-[12.5px] text-danger">{item.failure}</span>}
                    </Link>
                    <span className="flex flex-none flex-wrap items-center gap-2">{actions(item)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
        {children}
      </PageBody>

      {picking && (
        <Dialog title="Start from a blog post" busy={busy} onClose={() => setPicking(false)}>
          <p className="mt-1 text-[13.5px] text-muted">Its photo, title, description and link are copied into the newsletter. The post itself does not change.</p>
          <ul className="mt-4 divide-y divide-line-soft rounded-card border border-line">
            {posts.map(post => (
              <li key={post.slug}>
                <button type="button" disabled={busy} onClick={() => run(() => startNewsletter({ slug: post.slug }))} className="flex w-full cursor-pointer items-center gap-3 p-2.5 text-left hover:bg-wash disabled:cursor-progress disabled:opacity-60">
                  <Image unoptimized src={post.image} alt="" width={72} height={48} className="h-12 w-18 flex-none rounded-control bg-wash object-cover" />
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-semibold text-primary">{post.title}</span>
                    <span className="text-[12.5px] text-muted">{post.date}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <ErrorText>{error}</ErrorText>
          <div className="mt-4 flex items-center gap-3">
            <Button disabled={busy} onClick={() => run(() => startNewsletter({ slug: null }))}>Start without a post</Button>
            {busy && <span role="status" className="text-[12.5px] text-muted">Making the draft…</span>}
          </div>
        </Dialog>
      )}
      {removing != null && (
        <Dialog title="Delete this draft?" busy={busy} onClose={() => setRemoving(null)}>
          <p className="mt-1 break-words text-[13.5px] text-muted">“{removing.title}” will be gone for good.</p>
          <ErrorText>{error}</ErrorText>
          <div className="mt-5 flex justify-end gap-2">
            <Button disabled={busy} onClick={() => setRemoving(null)}>Back</Button>
            <Button tone="danger" disabled={busy} onClick={() => run(() => deleteNewsletterDraft({ id: removing.id }))}>Delete</Button>
          </div>
        </Dialog>
      )}
    </>
  )
}
