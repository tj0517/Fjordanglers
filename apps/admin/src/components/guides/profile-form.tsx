'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { COUNTRIES } from '@fa/db/shared/countries'
import { FISH_ALL } from '@fa/db/shared/fish'
import { GUIDE_LANGUAGES } from '@fa/db/shared/guides/languages'
import type { GuideProfile } from '@fa/db/shared/guides/profile'
import { suggestGuideSlug } from '@fa/db/shared/guides/slug'
import { createGuideProfile, saveGuideProfile, type ProfileFields } from '@/actions/guide-profile'
import { ProfilePhoto } from './profile-photo'
import { SiteSwitch } from './site-switch'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL } from './ui'

export interface StoredProfile {
  id: string; slug: string | null; profile: GuideProfile; onSite: boolean; addressLocked: boolean
}

const EMPTY: GuideProfile = {
  full_name: '', country: '', city: null, bio: null, languages: [], fish_expertise: [], years_experience: null,
  avatar_url: null, cover_url: null, landscape_url: null, instagram_url: null, youtube_url: null,
}
const UNREACHABLE = { ok: false as const, message: 'Not saved. Please try again.', fields: undefined }

/** A guide's public profile (FA-A.33). `guide` null = a new one: photos come once the guide exists. */
export function ProfileForm({ guide, photos }: { guide: StoredProfile | null; photos: { id: string; url: string }[] }) {
  const router = useRouter()
  const stored = guide?.profile ?? EMPTY
  const [draft, setDraft] = useState(stored)
  // Until someone types an address, it follows the name and the country.
  const [typedSlug, setTypedSlug] = useState(guide?.slug ?? null)
  const [refused, setRefused] = useState<{ message: string; fields?: ProfileFields } | null>(null)
  const [saved, setSaved] = useState(false)
  const [saving, run] = useLockedAction()

  const slug = typedSlug ?? suggestGuideSlug(draft.full_name, draft.country)
  const dirty = slug !== (guide?.slug ?? '') || JSON.stringify(draft) !== JSON.stringify(stored)
  const errorOf = (field: string) => refused?.fields?.[field] ?? null

  function change(next: Partial<GuideProfile>) {
    setDraft(d => ({ ...d, ...next }))
    setSaved(false)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setRefused(null)
    setSaved(false)
    run(async () => {
      const result = await (guide == null
        ? createGuideProfile({ profile: draft, slug })
        : saveGuideProfile({ guideId: guide.id, profile: draft, slug })
      ).catch(() => UNREACHABLE)
      if (!result.ok) return setRefused(result)
      if (guide == null) return router.push(`/guides/${result.guideId}/profile`)
      setSaved(true)
      router.refresh()
    })
  }

  const text = (field: 'full_name' | 'city' | 'instagram_url' | 'youtube_url', label: string, extra: { required?: boolean; placeholder?: string } = {}) => (
    <Field id={field} label={label} error={errorOf(field)}>
      <input
        id={field} className={INPUT} value={draft[field] ?? ''} disabled={saving} autoComplete="off" {...extra}
        onChange={e => change({ [field]: e.target.value })}
      />
    </Field>
  )

  return (
    <>
      {guide != null && <SiteSwitch guideId={guide.id} onSite={guide.onSite} path={guide.slug == null ? null : `/guides/${guide.slug}`} unsaved={dirty} />}
      <form onSubmit={submit} aria-label="Public profile" className={`mt-6 flex flex-col gap-6 p-5 ${CARD}`}>
        <div className="grid gap-5 sm:grid-cols-2">
          {text('full_name', 'Name', { required: true })}
          <Field
            id="slug" label="Profile address" error={errorOf('slug')}
            hint={guide?.addressLocked ? 'This profile has been made public, so its address cannot be changed.' : 'It cannot be changed once the profile is public.'}
          >
            <span className="flex items-center gap-1 text-sm f-body text-primary/55">
              /guides/
              <input
                id="slug" className={INPUT} value={slug} readOnly={guide?.addressLocked} disabled={saving} autoComplete="off" spellCheck={false}
                onChange={e => { setTypedSlug(e.target.value); setSaved(false) }}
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

        {guide == null
          ? <p className="text-sm f-body text-primary/45">Photos are added after the guide is created.</p>
          : (
            <div className="grid gap-5 sm:grid-cols-3">
              {([['avatar_url', 'Photo', 'The guide’s face'], ['cover_url', 'Cover photo', 'On the guide’s card in the list'], ['landscape_url', 'Background photo', 'At the top of the profile']] as const).map(([field, label, hint]) => (
                <ProfilePhoto
                  key={field} guideId={guide.id} label={label} hint={hint} value={draft[field]} photos={photos} disabled={saving}
                  onPick={url => change({ [field]: url })}
                />
              ))}
            </div>
          )}

        <Field id="bio" label="About" error={errorOf('bio')}>
          <textarea id="bio" rows={8} className={INPUT} value={draft.bio ?? ''} disabled={saving} onChange={e => change({ bio: e.target.value })} />
        </Field>
        <Picks label="Languages" options={GUIDE_LANGUAGES} stored={stored.languages} value={draft.languages} disabled={saving} onChange={languages => change({ languages })} />
        <Picks label="Species" options={FISH_ALL} stored={stored.fish_expertise} value={draft.fish_expertise} disabled={saving} onChange={fish_expertise => change({ fish_expertise })} />

        <div className="grid gap-5 sm:grid-cols-3">
          <Field id="years_experience" label="Years of experience" error={errorOf('years_experience')}>
            <input
              id="years_experience" type="number" min={0} max={80} step={1} className={INPUT} disabled={saving} value={draft.years_experience ?? ''}
              onChange={e => change({ years_experience: e.target.value === '' ? null : Number(e.target.value) })}
            />
          </Field>
          {text('instagram_url', 'Instagram', { placeholder: 'https://www.instagram.com/…' })}
          {text('youtube_url', 'YouTube', { placeholder: 'https://www.youtube.com/@…' })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" tone="primary" disabled={saving}>{saving ? 'Saving…' : guide == null ? 'Create guide' : 'Save'}</Button>
          {guide == null && <span className="text-xs f-body text-primary/45">Visitors do not see a new guide until you show them on the site.</span>}
          {saved && !dirty && <span role="status" className="text-xs f-body text-primary/55">Saved</span>}
          <ErrorText>{refused?.message ?? null}</ErrorText>
        </div>
      </form>
    </>
  )
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error: string | null; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={SMALL_LABEL}>{label}</label>
      {children}
      {hint != null && <p className="mt-1 text-xs f-body text-primary/45">{hint}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

/** Any number of the known values, and of those the profile already had. */
function Picks({ label, options, stored, value, disabled, onChange }: {
  label: string; options: readonly string[]; stored: string[]; value: string[]; disabled: boolean; onChange: (value: string[]) => void
}) {
  const all = [...options, ...stored.filter(v => !options.includes(v))]
  return (
    <fieldset disabled={disabled}>
      <legend className={SMALL_LABEL}>{label}</legend>
      <div className="flex flex-wrap gap-2">
        {all.map(option => {
          const on = value.includes(option)
          return (
            <label key={option} className={`cursor-pointer rounded-full border px-3 py-1 text-xs f-body has-focus-visible:ring-2 ${on ? 'border-primary bg-primary text-white' : 'border-primary/12 bg-primary/4 text-primary/70'}`}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => onChange(on ? value.filter(v => v !== option) : [...value, option])} />
              {option}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
