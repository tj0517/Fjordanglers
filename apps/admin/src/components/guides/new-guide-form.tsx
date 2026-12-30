'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { COUNTRIES } from '@fa/db/shared/countries'
import { FISH_ALL } from '@fa/db/shared/fish'
import { GUIDE_LANGUAGES } from '@fa/db/shared/guides/languages'
import type { GuideProfile } from '@fa/db/shared/guides/profile'
import { suggestGuideSlug } from '@fa/db/shared/guides/slug'
import { createGuideProfile, type ProfileFields } from '@/actions/guide-profile'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'

const EMPTY: GuideProfile = {
  full_name: '', country: '', city: null, bio: null, languages: [], fish_expertise: [], years_experience: null,
  avatar_url: null, cover_url: null, landscape_url: null, instagram_url: null, youtube_url: null,
}
/** The Save button stands in the page's head, outside the form it sends. */
const FORM_ID = 'new-guide'
const UNREACHABLE = { ok: false as const, message: 'Not saved. Please try again.', fields: undefined }

/** A new guide (FA-A.33). Photos and trips come once the guide exists, on the profile screen. */
export function NewGuideForm() {
  const router = useRouter()
  const [draft, setDraft] = useState(EMPTY)
  // Until someone types an address, it follows the name and the country.
  const [typedSlug, setTypedSlug] = useState<string | null>(null)
  const [refused, setRefused] = useState<{ message: string; fields?: ProfileFields } | null>(null)
  const [saving, run] = useLockedAction()

  const slug = typedSlug ?? suggestGuideSlug(draft.full_name, draft.country)
  const errorOf = (field: string) => refused?.fields?.[field] ?? null

  function change(next: Partial<GuideProfile>) {
    setDraft(d => ({ ...d, ...next }))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setRefused(null)
    run(async () => {
      const result = await createGuideProfile({ profile: draft, slug }).catch(() => UNREACHABLE)
      if (!result.ok) return setRefused(result)
      router.push(`/guides/${result.guideId}/profile`)
    })
  }

  const text = (field: 'full_name' | 'city', label: string, extra: { required?: boolean } = {}) => (
    <Field id={field} label={label} error={errorOf(field)}>
      <input
        id={field} className={INPUT} value={draft[field] ?? ''} disabled={saving} autoComplete="off" {...extra}
        onChange={e => change({ [field]: e.target.value })}
      />
    </Field>
  )

  return (
    <>
      <PageHeader
        crumbs={[['Guides', '/guides'], ['New guide']]}
        label="Guides" title="New guide"
        sub="Visitors do not see a new guide until you show them on the site. Photos and trips are added after the guide is created."
        actions={<Button type="submit" form={FORM_ID} tone="accent" disabled={saving}>{saving ? 'Saving…' : 'Create guide'}</Button>}
        below={refused != null ? <ErrorText>{refused.message}</ErrorText> : undefined}
      />
      <PageBody className="max-w-[1120px]">
        <form id={FORM_ID} onSubmit={submit} aria-label="New guide" className="flex flex-col gap-4 lg:gap-5">
          <Part title="Basics">
            <div className="grid gap-4 sm:grid-cols-2">
              {text('full_name', 'Name', { required: true })}
              <Field
                id="slug" label="Profile address" error={errorOf('slug')}
                hint="It cannot be changed once the profile is public."
              >
                <span className="flex items-center gap-2 text-[13.5px] text-muted">
                  /guides/
                  <input
                    id="slug" className={INPUT} value={slug} disabled={saving} autoComplete="off" spellCheck={false}
                    onChange={e => setTypedSlug(e.target.value)}
                  />
                </span>
              </Field>
              <Field id="country" label="Country" error={errorOf('country')}>
                <select id="country" className={INPUT} value={draft.country} disabled={saving} required onChange={e => change({ country: e.target.value })}>
                  <option value="">Choose…</option>
                  {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              {text('city', 'Base (city)')}
            </div>
          </Part>

          <Part title="About">
            <div className="flex flex-col gap-4">
              <Field id="bio" label="About" error={errorOf('bio')}>
                <textarea id="bio" rows={8} className={`${INPUT} resize-y`} value={draft.bio ?? ''} disabled={saving} onChange={e => change({ bio: e.target.value })} />
              </Field>
              <Picks label="Languages" options={GUIDE_LANGUAGES} value={draft.languages} disabled={saving} onChange={languages => change({ languages })} />
              <Picks label="Species" options={FISH_ALL} value={draft.fish_expertise} disabled={saving} onChange={fish_expertise => change({ fish_expertise })} />
              <div className="sm:max-w-[calc(50%-0.5rem)]">
                <Field id="years_experience" label="Years of experience" error={errorOf('years_experience')}>
                  <input
                    id="years_experience" type="number" min={0} max={80} step={1} className={INPUT} disabled={saving} value={draft.years_experience ?? ''}
                    onChange={e => change({ years_experience: e.target.value === '' ? null : Number(e.target.value) })}
                  />
                </Field>
              </div>
            </div>
          </Part>
        </form>
      </PageBody>
    </>
  )
}

/**
 * One group of the form: its name on the left on a computer, above the card on a phone.
 * A heading only, no label of its own: "About" is also the name of a field inside.
 */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start lg:gap-6">
      <h2 className={`${SECTION_TITLE} lg:pt-3`}>{title}</h2>
      <div className={`min-w-0 p-4 lg:p-5 ${CARD}`}>{children}</div>
    </div>
  )
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error: string | null; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={SMALL_LABEL}>{label}</label>
      {children}
      {hint != null && <p className="mt-1.5 text-[12.5px] text-muted">{hint}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

/** Any number of the known values. */
function Picks({ label, options, value, disabled, onChange }: {
  label: string; options: readonly string[]; value: string[]; disabled: boolean; onChange: (value: string[]) => void
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className={SMALL_LABEL}>{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(option => {
          const on = value.includes(option)
          return (
            <label key={option} className={`inline-flex min-h-9 cursor-pointer items-center rounded-control border px-2.5 text-[12.5px] font-medium has-focus-visible:ring-2 lg:min-h-7 ${on ? 'border-primary bg-primary text-surface' : 'border-control bg-surface text-primary hover:border-control-strong'}`}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => onChange(on ? value.filter(v => v !== option) : [...value, option])} />
              {option}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
