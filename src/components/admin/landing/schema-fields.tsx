'use client'

/**
 * A form generated from a section type's schema (FA-7.02). The server turns the type's zod schema
 * into JSON Schema (`sectionFormSchema`) and this draws one field per property — so a new type
 * (FA-7.04+) gets its editor without a hand-written form. What becomes what:
 *
 *   string                         one-line input (multi-line for `x-widget: markdown` or > 300 chars)
 *   string | null                  the same; emptied, it is saved as null
 *   string with enum               a select
 *   integer / number (| null)      a number input; emptied → null
 *   boolean                        a checkbox
 *   object with `x-widget: photo`  a photo field (Replace, alt, crop point)
 *   string with `x-widget: guide-ref` / `offer-ref`   a dropdown of active guides / offers (FA-7.04 D8)
 *   string with `x-widget: post-ref`   a dropdown of published blog posts (FA-7.07)
 *   array, `maxItems: 0`           not shown — the type does not use it
 *   array of photos                a photo list
 *   array of objects / strings     an item list: add, remove, move up / down
 *   object                         its fields, grouped
 *   anything else                  not shown (the save still validates it)
 *
 * Labels come from `title` (zod `.meta({ title })`), hints from `description`. Validation is the
 * server's: messages come back keyed by path (`content.items.1.title`) and show under each field.
 */
import { useId } from 'react'
import { Counter, FieldLabel, Hint, RED, SelectInput, TextArea, TextInput } from '@/components/admin/editor-fields'
import type { FormValue } from '@/lib/landing/editor'
import { PhotoField, type PhotoValue } from './photo-field'
import { PdfField } from './pdf-field'
import { useLandingEditor } from './editor-context'

export type JsonSchema = {
  type?: string | string[]
  anyOf?: JsonSchema[]
  properties?: Record<string, JsonSchema>
  required?: string[]
  items?: JsonSchema
  enum?: unknown[]
  title?: string
  description?: string
  maxLength?: number
  minLength?: number
  maxItems?: number
  minItems?: number
  default?: unknown
  'x-widget'?: string
}


type FieldProps = {
  schema: JsonSchema
  value: FormValue | undefined
  onChange: (value: FormValue) => void
  path: string
  label: string
  required: boolean
  errors: Record<string, string>
}

const smallButton = 'px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30 disabled:cursor-not-allowed'
const smallButtonStyle = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }

/** `X | null` → X, nullable. Anything else is itself, not nullable. */
function unwrap(schema: JsonSchema): { node: JsonSchema; nullable: boolean } {
  const options = schema.anyOf
  if (options != null && options.length === 2) {
    const other = options.find(o => o.type !== 'null')
    if (other != null && options.some(o => o.type === 'null')) {
      return { node: { ...other, title: schema.title ?? other.title, description: schema.description ?? other.description }, nullable: true }
    }
  }
  return { node: schema, nullable: false }
}

function humanise(key: string): string {
  const words = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const isPhotoSchema = (s: JsonSchema) => s['x-widget'] === 'photo'

function isRecord(v: unknown): v is { [key: string]: FormValue } {
  return v != null && typeof v === 'object' && !Array.isArray(v)
}

function asPhoto(v: FormValue | undefined): PhotoValue | null {
  if (!isRecord(v)) return null
  const { path, alt, focus } = v
  return typeof path === 'string' ? { path, alt: typeof alt === 'string' ? alt : '', focus: typeof focus === 'string' ? focus : '50% 50%' } : null
}

/** The value a new list entry starts with. A photo starts empty (null) until one is picked. */
function emptyValueFor(schema: JsonSchema): FormValue {
  const { node, nullable } = unwrap(schema)
  if (isPhotoSchema(node)) return null
  if (node.default !== undefined) return node.default as FormValue
  if (nullable && node.type !== 'string') return null
  if (node.enum != null && node.enum.length > 0) return node.enum[0] as FormValue
  switch (node.type) {
    case 'string': return nullable ? null : ''
    case 'integer':
    case 'number': return null
    case 'boolean': return false
    case 'array': return []
    case 'object': {
      const out: { [key: string]: FormValue } = {}
      for (const [k, s] of Object.entries(node.properties ?? {})) out[k] = emptyValueFor(s)
      return out
    }
    default: return null
  }
}

function FieldError({ message }: { message: string | undefined }) {
  return message == null ? null : <p className="mt-1 text-xs f-body" data-field-error style={{ color: RED }}>{message}</p>
}

/** The fields of an object schema, in its order. The root of a section's content is one. */
export function SchemaObjectFields({
  schema,
  value,
  onChange,
  path,
  errors,
}: {
  schema: JsonSchema
  value: { [key: string]: FormValue }
  onChange: (value: { [key: string]: FormValue }) => void
  path: string
  errors: Record<string, string>
}) {
  const required = new Set(schema.required ?? [])
  return (
    <div className="flex flex-col gap-6">
      {/* `x-widget: 'hidden'` = kept in the data, not shown (its value rides along in `value`). */}
      {Object.entries(schema.properties ?? {}).filter(([, child]) => (child['x-widget'] ?? unwrap(child).node['x-widget']) !== 'hidden').map(([key, child]) => (
        <SchemaField
          key={key}
          schema={child}
          value={value[key]}
          onChange={v => onChange({ ...value, [key]: v })}
          path={path === '' ? key : `${path}.${key}`}
          label={child.title ?? unwrap(child).node.title ?? humanise(key)}
          required={required.has(key)}
          errors={errors}
        />
      ))}
    </div>
  )
}

function SchemaField(props: FieldProps) {
  const { schema, value, onChange, path, label, errors } = props
  const { node, nullable } = unwrap(schema)
  const id = useId()
  const error = errors[path]
  const description = node.description

  if ((node['x-widget'] ?? schema['x-widget']) === 'pdf') {
    return <PdfField label={label} value={typeof value === 'string' && value !== '' ? value : null} onChange={onChange} error={error} hint={description ?? schema.description} />
  }

  if (isPhotoSchema(node)) {
    return (
      <PhotoField
        label={label}
        value={asPhoto(value)}
        onChange={onChange}
        onRemove={nullable ? () => onChange(null) : undefined}
        errors={errors}
        errorKey={path}
        hint={description}
      />
    )
  }

  if (node.type === 'array') {
    if (node.maxItems === 0) return null
    return <ArrayField {...props} schema={node} />
  }

  if (node.type === 'object') {
    return (
      <fieldset className="rounded-2xl p-4" style={{ border: '1.5px solid rgba(10,46,77,0.1)' }}>
        <legend className="px-2 text-xs font-semibold uppercase tracking-[0.16em] f-body" style={{ color: 'rgba(10,46,77,0.55)' }}>{label}</legend>
        <SchemaObjectFields schema={node} value={isRecord(value) ? value : {}} onChange={onChange} path={path} errors={errors} />
        <FieldError message={error} />
      </fieldset>
    )
  }

  const required = props.required && !nullable && (node.type !== 'string' || (node.minLength ?? 0) > 0)

  // The mark may sit on the nullable wrapper or on the string inside it.
  const widget = node['x-widget'] ?? schema['x-widget']
  if (widget === 'guide-ref' || widget === 'offer-ref' || widget === 'post-ref') {
    const kind = widget === 'guide-ref' ? 'guides' : widget === 'offer-ref' ? 'offers' : 'posts'
    return <RefField {...props} kind={kind} nullable={nullable} description={description ?? schema.description} />
  }

  if (node.enum != null) {
    return (
      <div>
        <FieldLabel htmlFor={id} required={required}>{label}</FieldLabel>
        <SelectInput id={id} value={String(value ?? '')} onChange={e => onChange(e.target.value)} aria-invalid={error != null}>
          {nullable && <option value="">—</option>}
          {node.enum.map(o => <option key={String(o)} value={String(o)}>{String(o)}</option>)}
        </SelectInput>
        {description != null && <Hint>{description}</Hint>}
        <FieldError message={error} />
      </div>
    )
  }

  if (node.type === 'string') {
    const text = typeof value === 'string' ? value : ''
    const multiline = node['x-widget'] === 'markdown' || (node.maxLength ?? 0) > 300
    const set = (v: string) => onChange(nullable && v === '' ? null : v)
    return (
      <div>
        <FieldLabel htmlFor={id} required={required}>{label}</FieldLabel>
        {multiline
          ? <TextArea id={id} rows={node['x-widget'] === 'markdown' ? 10 : 4} value={text} invalid={error != null} onChange={e => set(e.target.value)} />
          : <TextInput id={id} value={text} invalid={error != null} onChange={e => set(e.target.value)} />}
        {node.maxLength != null && <Counter id={`${id}-count`} value={text} max={node.maxLength} />}
        {description != null && <Hint>{description}</Hint>}
        <FieldError message={error} />
      </div>
    )
  }

  if (node.type === 'integer' || node.type === 'number') {
    return (
      <div>
        <FieldLabel htmlFor={id} required={required}>{label}</FieldLabel>
        <TextInput
          id={id}
          type="number"
          step={node.type === 'integer' ? 1 : 'any'}
          value={typeof value === 'number' ? String(value) : ''}
          invalid={error != null}
          onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
        {description != null && <Hint>{description}</Hint>}
        <FieldError message={error} />
      </div>
    )
  }

  if (node.type === 'boolean') {
    return (
      <div>
        <label htmlFor={id} className="inline-flex items-center gap-2 text-sm f-body" style={{ color: '#0A2E4D' }}>
          <input id={id} type="checkbox" checked={value === true} onChange={e => onChange(e.target.checked)} />
          {label}
        </label>
        {description != null && <Hint>{description}</Hint>}
        <FieldError message={error} />
      </div>
    )
  }

  return null
}

/**
 * A pointer at a guide or an offer (FA-7.04 D8): a dropdown of the active ones, by name. A stored id
 * the list no longer holds (the guide went inactive) stays selectable as "not active", so opening a
 * section never silently changes it — the save then refuses it with a message at this field.
 */
function RefField({ value, onChange, path, label, errors, kind, nullable, description }: FieldProps & {
  kind: 'guides' | 'offers' | 'posts'
  nullable: boolean
  description: string | undefined
}) {
  const id = useId()
  const options = useLandingEditor().refOptions[kind] ?? []
  const current = typeof value === 'string' ? value : ''
  const known = current === '' || options.some(o => o.id === current)
  const error = errors[path]
  return (
    <div>
      <FieldLabel htmlFor={id} required={!nullable}>{label}</FieldLabel>
      <SelectInput id={id} value={current} onChange={e => onChange(e.target.value === '' ? (nullable ? null : '') : e.target.value)} aria-invalid={error != null}>
        <option value="">{nullable ? '— none —' : '— pick one —'}</option>
        {!known && <option value={current}>({kind === 'posts' ? 'not published' : 'not active'}) {current}</option>}
        {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </SelectInput>
      {description != null && <Hint>{description}</Hint>}
      <FieldError message={error} />
    </div>
  )
}

/**
 * A one-line name for a list entry: its first non-empty text field, in the schema's field order —
 * not the stored object's: jsonb keeps keys sorted by length, so "meta" would come before "title".
 */
function entryName(value: FormValue | undefined, itemSchema: JsonSchema): string | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value
  if (isRecord(value)) {
    const keys = [...Object.keys(unwrap(itemSchema).node.properties ?? {}), ...Object.keys(value)]
    for (const k of keys) {
      const v = value[k]
      if (typeof v === 'string' && v.trim() !== '' && !v.includes('/')) return v
    }
  }
  return null
}

function ArrayField({ schema, value, onChange, path, label, errors }: FieldProps) {
  const list = Array.isArray(value) ? value : []
  const itemSchema = schema.items ?? {}
  const max = schema.maxItems
  const error = errors[path]
  const photos = isPhotoSchema(unwrap(itemSchema).node)
  const objectItems = !photos && unwrap(itemSchema).node.type === 'object'

  const move = (i: number, d: -1 | 1) => {
    const next = [...list]
    const [entry] = next.splice(i, 1)
    if (entry === undefined) return
    next.splice(i + d, 0, entry)
    onChange(next)
  }
  const remove = (i: number) => onChange(list.filter((_, idx) => idx !== i))
  const replace = (i: number, v: FormValue) => onChange(list.map((x, idx) => (idx === i ? v : x)))

  return (
    <div data-testid={`list-${path}`}>
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <FieldLabel>{label}</FieldLabel>
        <span className="text-xs f-body tabular-nums" style={{ color: 'rgba(10,46,77,0.45)' }}>{list.length}{max != null ? ` / ${max}` : ''}</span>
      </div>
      {schema.description != null && <Hint>{schema.description}</Hint>}
      <ol className="flex flex-col gap-3 mt-2">
        {list.map((entry, i) => {
          const entryPath = `${path}.${i}`
          const controls = (
            <div className="flex gap-2 flex-wrap">
              <button type="button" className={smallButton} style={smallButtonStyle} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${label} ${i + 1} up`}>Move up</button>
              <button type="button" className={smallButton} style={smallButtonStyle} disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${label} ${i + 1} down`}>Move down</button>
              <button type="button" className={smallButton} style={smallButtonStyle} onClick={() => remove(i)} aria-label={`Remove ${label} ${i + 1}`}>Remove</button>
            </div>
          )
          if (photos) {
            return (
              <li key={i} className="flex flex-col gap-2" data-testid={`entry-${entryPath}`}>
                <PhotoField label={`Photo ${i + 1}`} value={asPhoto(entry)} onChange={v => replace(i, v)} errors={errors} errorKey={entryPath} />
                {controls}
              </li>
            )
          }
          return (
            <li key={i} data-testid={`entry-${entryPath}`} className="rounded-2xl p-4 flex flex-col gap-4" style={{ border: `1.5px solid ${errors[entryPath] != null ? RED : 'rgba(10,46,77,0.1)'}`, background: '#FFFFFF' }}>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-sm font-semibold f-body" style={{ color: '#0A2E4D' }}>
                  {i + 1}. {entryName(entry, itemSchema) ?? <span style={{ color: 'rgba(10,46,77,0.4)' }}>(empty)</span>}
                </span>
                {controls}
              </div>
              {objectItems
                ? <SchemaObjectFields schema={unwrap(itemSchema).node} value={isRecord(entry) ? entry : {}} onChange={v => replace(i, v)} path={entryPath} errors={errors} />
                : <SchemaField schema={itemSchema} value={entry} onChange={v => replace(i, v)} path={entryPath} label={`${label} ${i + 1}`} required errors={errors} />}
              <FieldError message={errors[entryPath]} />
            </li>
          )
        })}
      </ol>
      <button
        type="button"
        className={`${smallButton} mt-3`}
        style={smallButtonStyle}
        disabled={max != null && list.length >= max}
        onClick={() => onChange([...list, emptyValueFor(itemSchema)])}
      >
        {photos ? 'Add photo' : 'Add item'}
      </button>
      <FieldError message={error} />
    </div>
  )
}
