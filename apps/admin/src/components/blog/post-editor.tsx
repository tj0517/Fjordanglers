'use client'

import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useLockedAction } from '@fa/ui/use-locked-action'
import type { BlogGuideOption } from '@fa/db/blog-admin'
import type { BlogActionResult } from '@fa/db/blog-write'
import { findDroppedHtml } from '@fa/db/shared/blog/dropped-html'
import {
  BLOCKS_CHEAT_SHEET, BlogPostPayloadSchema, DESCRIPTION_MAX, missingForPublish, PUBLISH_FIELD_LABELS, SEO_TITLE_MAX, suggestBlogSlug,
  type BlogPostPayload, type BlogStatus,
} from '@fa/db/shared/blog/editor'
import type { ArticleDraft } from '@fa/db/shared/blog/preview'
import { COUNTRIES } from '@fa/db/shared/countries'
import { savePost, setPostStatus } from '@/actions/blog'
import { StateBadge } from '@/components/pages/state-badge'
import { PhotoField } from '@/components/photos/photo-field'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { ErrorBox } from '@/components/ui/states'
import { Tabs } from '@/components/ui/tabs'
import { useLeaveGuard } from '@/lib/use-leave-guard'
import { ArticleFrame } from './article-frame'

export type PostFields = Omit<BlogPostPayload, 'status'> & { seo_title: string; description: string; image_alt: string }
type Field = keyof PostFields

const LABELS: Partial<Record<Field, string>> = { title: 'Title', slug: 'Address', category: 'Category', ...PUBLISH_FIELD_LABELS }
const FAILED: BlogActionResult = { success: false, error: 'No connection. Nothing was saved; try again.' }
const TABS = [{ key: 'write', label: 'Write' }, { key: 'preview', label: 'Preview' }] as const

/** Writing one article, with the finished article beside it. On a phone: two tabs. */
export function PostEditor({ id, initial, initialStatus, publishedAt, today, guides, site }: {
  /** Null: a new article. */
  id: string | null; initial: PostFields; initialStatus: BlogStatus
  /** Set once the article has been public; after that its address is fixed. */
  publishedAt: string | null
  today: string; guides: BlogGuideOption[]; site: string
}) {
  const router = useRouter()
  const [post, setPost] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [status, setStatus] = useState(initialStatus)
  const [wasPublic, setWasPublic] = useState(initialStatus === 'published' || publishedAt != null)
  // A new article follows its title until someone edits the address; an existing one never does.
  const [ownAddress, setOwnAddress] = useState(id != null)
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  const [missing, setMissing] = useState<Field[]>([])
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busy, run] = useLockedAction()

  const dirty = (Object.keys(post) as Field[]).some(key => post[key] !== saved[key])
  const { leave } = useLeaveGuard(dirty)

  const change = (patch: Partial<PostFields>) => {
    setMessage(null)
    setMissing(now => now.filter(field => !(field in patch)))
    setPost(now => ({ ...now, ...patch }))
  }

  // The server's own schema. Something too long stops a draft as well: the database refuses it.
  const problems: Partial<Record<Field, string>> = {}
  const checked = BlogPostPayloadSchema.safeParse({ ...post, status: 'draft' })
  if (!checked.success) for (const { path, message: text } of checked.error.issues) problems[path[0] as Field] ??= text
  const problem = (field: Field): string | null => {
    if (missing.includes(field)) return `${LABELS[field]} is missing.`
    // An empty required field is said when the person asks to save, not while the form is still empty.
    return post[field] === '' ? null : problems[field] ?? null
  }

  function save(target: BlogStatus) {
    const empty = (['title', 'slug', 'category'] as const).filter(field => post[field].trim() === '')
    const gaps: Field[] = [...empty, ...(target === 'published' ? missingForPublish(post) : [])]
    setMissing(gaps)
    if (gaps.length > 0) {
      setTab('write')
      setMessage({ error: true, text: `${target === 'published' && status !== 'published' ? 'Not published' : 'Not saved'}. Missing: ${gaps.map(field => LABELS[field]).join(', ')}.` })
      return
    }
    const wrong = Object.values(problems)[0]
    if (wrong != null) return setMessage({ error: true, text: `Not saved. ${wrong}.`.replace(/\.\.$/, '.') })
    const sent = post
    setMessage(null)
    run(async () => {
      const result = await savePost({ id, post: { ...sent, status: target } }).catch(() => FAILED)
      if (!result.success) {
        setMissing(result.missing ?? [])
        return setMessage({ error: true, text: result.error })
      }
      if (id == null) return leave(() => router.replace(`/blog/${result.id}`))
      setSaved(sent)
      done(result.status, result.status === 'published' ? 'Saved. The site shows this version now.' : 'Saved as a draft.')
    })
  }

  function unpublish() {
    if (id == null || !window.confirm('Unpublish this article? It disappears from the site, the blog list and the sitemap.')) return
    setMessage(null)
    run(async () => {
      const result = await setPostStatus({ id, status: 'draft' }).catch(() => FAILED)
      if (result.success) done('draft', 'Unpublished. The article is no longer on the site.')
      else setMessage({ error: true, text: result.error })
    })
  }

  function done(next: BlogStatus, text: string) {
    setStatus(next)
    if (next === 'published') setWasPublic(true)
    setMessage({ error: false, text })
    router.refresh()
  }

  const text = useDeferredValue(post.body_md)
  const dropped = useMemo(() => findDroppedHtml(text), [text])
  const draft = useMemo((): ArticleDraft => ({
    title: post.title, description: post.description, bodyMd: post.body_md, imageUrl: post.image_url, imageAlt: post.image_alt,
    category: post.category, country: post.country, publishedAt: publishedAt ?? today,
  }), [post, publishedAt, today])

  const published = status === 'published'
  const off = busy || uploading
  const title = saved.title || 'New post'
  const input = (field: 'title' | 'slug' | 'seo_title' | 'image_alt' | 'category') => ({
    id: field, className: INPUT, value: post[field], 'aria-invalid': problem(field) != null,
    onChange: (event: { target: { value: string } }) => change({ [field]: event.target.value }),
  })

  return (
    <>
      <PageHeader
        crumbs={[['Blog', '/blog'], [title]]} label="Blog" title={title}
        sub={<span className="flex flex-wrap items-center gap-2"><StateBadge off={!published}>{published ? 'Published' : 'Draft'}</StateBadge>{dirty ? 'Unsaved changes' : id == null ? 'Not saved yet' : 'Saved'}</span>}
        actions={published
          ? <>
              <Button disabled={busy} onClick={unpublish}>Unpublish</Button>
              <Button tone="accent" disabled={off} onClick={() => save('published')}>{busy ? 'Saving…' : 'Save changes'}</Button>
            </>
          : <>
              <Button disabled={off} onClick={() => save('draft')}>{busy ? 'Saving…' : 'Save draft'}</Button>
              <Button tone="accent" disabled={off} onClick={() => save('published')}>Publish</Button>
            </>}
        below={message == null ? undefined : message.error ? <ErrorBox>{message.text}</ErrorBox> : (
          <p role="status" className="text-[13.5px] text-subtle">
            {message.text}
            {published && <> <a href={`${site}/blog/${saved.slug}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">View the article</a></>}
          </p>
        )}
        tabs={<div><div className="lg:hidden"><Tabs items={[...TABS]} active={tab} path={id == null ? '/blog/new' : `/blog/${id}`} onPick={setTab} /></div></div>}
      />
      <PageBody>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <section aria-label="Write" className={`min-w-0 space-y-4 ${tab === 'write' ? '' : 'max-lg:hidden'}`}>
            <div className={`${CARD} space-y-4 p-4 lg:p-5`}>
              <Labelled id="title" label="Title" problem={problem('title')}>
                <input {...input('title')} onChange={event => change({ title: event.target.value, ...(!ownAddress && !wasPublic ? { slug: suggestBlogSlug(event.target.value) } : {}) })} />
              </Labelled>
              <Labelled id="slug" label="Address" problem={problem('slug')} note={wasPublic ? 'Fixed: this article has been public, and search engines know its address.' : 'It can be changed until the article is published for the first time.'}>
                <span className="flex items-center gap-2 text-muted">/blog/<input {...input('slug')} disabled={wasPublic} onChange={event => { setOwnAddress(true); change({ slug: event.target.value }) }} /></span>
              </Labelled>
              <Labelled id="seo_title" label="SEO title" problem={problem('seo_title')} note={`The title in Google. ${post.seo_title.length}/${SEO_TITLE_MAX}`}><input {...input('seo_title')} /></Labelled>
              <Labelled id="description" label="Meta description" problem={problem('description')} note={`Under the title in Google, on the blog list and at the top of the article. ${post.description.length}/${DESCRIPTION_MAX}`}>
                <textarea id="description" rows={3} className={`${INPUT} resize-y`} value={post.description} aria-invalid={problem('description') != null} onChange={event => change({ description: event.target.value })} />
              </Labelled>
              <div className="grid gap-4 lg:grid-cols-3">
                <Labelled id="category" label="Category" problem={problem('category')}><input {...input('category')} /></Labelled>
                <Labelled id="country" label="Country">
                  <select id="country" className={INPUT} value={post.country ?? ''} onChange={event => change({ country: event.target.value || null })}>
                    <option value="">No country</option>
                    {COUNTRIES.map(country => <option key={country}>{country}</option>)}
                  </select>
                </Labelled>
                <Labelled id="guide" label="Guide">
                  <select id="guide" className={INPUT} value={post.guide_id ?? ''} onChange={event => change({ guide_id: event.target.value || null })}>
                    <option value="">No guide</option>
                    {guides.map(guide => <option key={guide.id} value={guide.id}>{guide.name}{guide.country != null ? ` · ${guide.country}` : ''}</option>)}
                  </select>
                </Labelled>
              </div>
              <PhotoField label="Hero image" url={post.image_url} folder="blog" site={site} problem={problem('image_url')} onChange={image_url => change({ image_url })} onBusy={setUploading} />
              <Labelled id="image_alt" label="Image alt text" problem={problem('image_alt')} note="What is in the picture, for someone who cannot see it."><input {...input('image_alt')} /></Labelled>
            </div>
            <div className={`${CARD} space-y-3 p-4 lg:p-5`}>
              <Labelled id="body_md" label="Article text" problem={problem('body_md')}>
                <textarea id="body_md" rows={28} spellCheck className={`${INPUT} resize-y font-mono leading-relaxed`} value={post.body_md} aria-invalid={problem('body_md') != null} onChange={event => change({ body_md: event.target.value })} />
              </Labelled>
              {dropped.length > 0 && <p role="alert" className="text-[12.5px] text-danger">HTML in the text is not shown on the site (found: <code>{dropped.join(' ')}</code>). Write it as Markdown instead.</p>}
              <details className="text-[13px] text-subtle">
                <summary className="cursor-pointer font-medium">Blocks you can use</summary>
                <pre className="mt-2 overflow-x-auto rounded-control bg-wash p-3 text-xs">{BLOCKS_CHEAT_SHEET}</pre>
              </details>
            </div>
          </section>
          <section aria-label="Preview" className={`min-w-0 lg:sticky lg:top-16 ${tab === 'preview' ? '' : 'max-lg:hidden'}`}>
            <ArticleFrame site={site} draft={draft} />
          </section>
        </div>
      </PageBody>
    </>
  )
}

function Labelled({ id, label, note, problem = null, children }: { id: string; label: string; note?: string; problem?: string | null; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={SMALL_LABEL}>{label}</label>
      {children}
      {note != null && <span className="mt-1.5 block text-[12.5px] text-muted">{note}</span>}
      <ErrorText>{problem}</ErrorText>
    </div>
  )
}
