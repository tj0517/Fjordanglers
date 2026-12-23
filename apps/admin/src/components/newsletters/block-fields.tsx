'use client'

import { useId } from 'react'
import type { NewsletterBlock, NewsletterProblems } from '@fa/db/shared/newsletter/content'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { PictureField } from './picture-field'

interface FieldProps { label: string; value: string; onChange: (value: string) => void; problem?: string | null; note?: string; rows?: number; max?: number; placeholder?: string }

/** A labelled text field; with `rows`, one that takes several lines. */
export function Field({ label, value, onChange, problem = null, note, rows, max = 300, placeholder }: FieldProps) {
  const id = useId()
  const shared = { id, value, maxLength: max, placeholder, 'aria-invalid': problem != null, 'aria-describedby': `${id}-more` }
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={SMALL_LABEL}>{label}</label>
      {rows == null
        ? <input {...shared} className={INPUT} onChange={event => onChange(event.target.value)} />
        : <textarea {...shared} rows={rows} className={`${INPUT} resize-y`} onChange={event => onChange(event.target.value)} />}
      <div id={`${id}-more`}>
        {note != null && <span className="mt-1.5 block text-[12.5px] text-muted">{note}</span>}
        <ErrorText>{problem}</ErrorText>
      </div>
    </div>
  )
}

const LINK = { max: 2000, placeholder: 'https://' }

/** The fields of one block. `problems` is empty until the person asks for a test. */
export function BlockFields({ block, storage, problems, onChange }: { block: NewsletterBlock; storage: string; problems: NewsletterProblems; onChange: (block: NewsletterBlock) => void }) {
  const problem = (field: string) => problems[`blocks.${block.id}.${field}`] ?? null

  switch (block.kind) {
    case 'text':
      return (
        <>
          <Field label="Heading (optional)" value={block.heading} onChange={heading => onChange({ ...block, heading })} />
          <Field label="Text" rows={6} max={10_000} value={block.text} problem={problem('text')} onChange={text => onChange({ ...block, text })} note="An empty line starts a new paragraph. A link: [words](https://…)" />
        </>
      )
    case 'article':
      return (
        <>
          <PictureField label="Photo of the article" image={block.image} use="mail" storage={storage} problem={problem('image')} onChange={image => onChange({ ...block, image })} />
          <Field label="Title" value={block.title} problem={problem('title')} onChange={title => onChange({ ...block, title })} />
          <Field label="Description" rows={3} max={1000} value={block.description} onChange={description => onChange({ ...block, description })} />
          <div className="grid gap-3 lg:grid-cols-2">
            <Field label="Button" value={block.button} problem={problem('button')} onChange={button => onChange({ ...block, button })} />
            <Field label="Link" {...LINK} value={block.link} problem={problem('link')} onChange={link => onChange({ ...block, link })} />
          </div>
        </>
      )
    case 'picture':
      return (
        <>
          <PictureField label="Picture" image={block.image} use="mail" storage={storage} problem={problem('image')} onChange={image => onChange({ ...block, image })} />
          <Field label="What is in the picture" value={block.alt} problem={problem('alt')} onChange={alt => onChange({ ...block, alt })} />
          <Field label="Caption (optional)" max={500} value={block.caption} onChange={caption => onChange({ ...block, caption })} />
          <Field label="Link (optional)" {...LINK} value={block.link} problem={problem('link')} onChange={link => onChange({ ...block, link })} />
        </>
      )
    case 'dark':
      return (
        <>
          <Field label="Small line above" value={block.eyebrow} onChange={eyebrow => onChange({ ...block, eyebrow })} />
          <Field label="Big title" value={block.title} problem={problem('title')} onChange={title => onChange({ ...block, title })} />
          <Field label="Sentence" rows={2} max={1000} value={block.text} onChange={text => onChange({ ...block, text })} />
        </>
      )
    case 'numbers':
      return (
        <>
          {block.items.map((item, i) => {
            const set = (patch: Partial<typeof item>) => onChange({ ...block, items: block.items.map((other, j) => (j === i ? { ...other, ...patch } : other)) })
            return (
              <div key={i} className="grid grid-cols-[90px_1fr] gap-3">
                <Field label={`Number ${i + 1}`} max={12} value={item.value} problem={problem(`${i}.value`)} onChange={value => set({ value })} />
                <Field label="Label" value={item.label} problem={problem(`${i}.label`)} onChange={label => set({ label })} />
              </div>
            )
          })}
          {block.items.length < 3
            ? <Button size="sm" onClick={() => onChange({ ...block, items: [...block.items, { label: '', value: '' }] })}>Add a third number</Button>
            : <Button size="sm" onClick={() => onChange({ ...block, items: block.items.slice(0, 2) })}>Remove the third number</Button>}
        </>
      )
    case 'trip':
      return (
        <>
          <Field label="Title" value={block.title} problem={problem('title')} onChange={title => onChange({ ...block, title })} />
          {block.tiles.map((tile, i) => {
            const set = (patch: Partial<typeof tile>) => onChange({ ...block, tiles: block.tiles.map((other, j) => (j === i ? { ...other, ...patch } : other)) })
            return (
              <div key={i} className="grid grid-cols-2 gap-3">
                <Field label={`Tile ${i + 1}`} max={40} value={tile.label} problem={problem(`${i}.label`)} onChange={label => set({ label })} />
                <Field label="Value" max={60} value={tile.value} problem={problem(`${i}.value`)} onChange={value => set({ value })} />
              </div>
            )
          })}
          <div className="grid gap-3 lg:grid-cols-2">
            <Field label="Button" value={block.button} problem={problem('button')} onChange={button => onChange({ ...block, button })} />
            <Field label="Link" {...LINK} value={block.link} problem={problem('link')} onChange={link => onChange({ ...block, link })} />
          </div>
        </>
      )
    case 'button':
      return (
        <div className="grid gap-3 lg:grid-cols-2">
          <Field label="Text" value={block.text} problem={problem('text')} onChange={text => onChange({ ...block, text })} />
          <Field label="Link" {...LINK} value={block.link} problem={problem('link')} onChange={link => onChange({ ...block, link })} />
        </div>
      )
  }
}
