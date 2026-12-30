'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useLockedAction } from '@fa/ui/use-locked-action'
import type { GuideTripChoices } from '@fa/db/guide-trips'
import { GUIDE_TRIPS_MAX } from '@fa/db/shared/guides/trips'
import { saveGuideProfile } from '@/actions/guide-profile'
import { ProfilePhoto } from './profile-photo'
import { SiteSwitch } from './site-switch'
import { StateBadge } from '@/components/pages/state-badge'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'

export interface StoredScreen {
  id: string; name: string; slug: string | null
  avatarUrl: string | null; backgroundUrl: string | null; bio: string | null; onSite: boolean
}

const FORM_ID = 'guide-profile'
const UNREACHABLE = { ok: false as const, message: 'Not saved. Please try again.' }

/** A guide's public profile (FA-A.45): profile photo, background photo, description and trips, and nothing else. */
export function ProfileEditor({ guide, photos, trips }: { guide: StoredScreen; photos: { id: string; url: string }[]; trips: GuideTripChoices }) {
  const router = useRouter()
  const stored = { avatarUrl: guide.avatarUrl, backgroundUrl: guide.backgroundUrl, bio: guide.bio ?? '', tripIds: trips.current }
  const [draft, setDraft] = useState(stored)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [saving, run] = useLockedAction()

  const dirty = JSON.stringify(draft) !== JSON.stringify(stored)
  const change = (next: Partial<typeof draft>) => { setDraft(d => ({ ...d, ...next })); setSaved(false) }

  function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaved(false)
    run(async () => {
      const result = await saveGuideProfile({ guideId: guide.id, ...draft }).catch(() => UNREACHABLE)
      if (!result.ok) return setError(('fields' in result && result.fields != null ? Object.values(result.fields)[0] : null) ?? result.message)
      // Nothing attached = the site's own list, which is what the screen shows from now on.
      setDraft(d => ({ ...d, bio: d.bio.trim(), tripIds: d.tripIds.length === 0 ? trips.automatic : d.tripIds }))
      setSaved(true)
      router.refresh()
    })
  }

  return (
    <>
      <PageHeader
        crumbs={[['Guides', '/guides'], [guide.name, `/guides/${guide.id}`], ['Public profile']]}
        label={guide.name} title="Public profile"
        actions={<Button type="submit" form={FORM_ID} tone="accent" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>}
        below={error != null || (saved && !dirty) ? (
          <div>
            {saved && !dirty && <p role="status" className="text-[12.5px] text-subtle">Saved</p>}
            <ErrorText>{error}</ErrorText>
          </div>
        ) : undefined}
      />
      <PageBody className="max-w-[820px]">
        <SiteSwitch guideId={guide.id} onSite={guide.onSite} path={guide.slug == null ? null : `/guides/${guide.slug}`} unsaved={dirty} />
        <form id={FORM_ID} onSubmit={submit} aria-label="Public profile" className="flex flex-col gap-4 lg:gap-5">
          <div className={`grid gap-5 p-4 sm:grid-cols-2 lg:p-5 ${CARD}`}>
            <ProfilePhoto
              guideId={guide.id} label="Profile photo" hint="The guide’s face. No logos." value={draft.avatarUrl} photos={photos} disabled={saving}
              onPick={avatarUrl => change({ avatarUrl })}
            />
            <ProfilePhoto
              guideId={guide.id} label="Background photo" hint="At the top of the profile and on the guide’s card." value={draft.backgroundUrl} photos={photos} disabled={saving}
              onPick={backgroundUrl => change({ backgroundUrl })}
            />
          </div>
          <div className={`p-4 lg:p-5 ${CARD}`}>
            <label htmlFor="bio" className={SMALL_LABEL}>Description</label>
            <textarea id="bio" rows={10} maxLength={6000} className={`${INPUT} resize-y`} value={draft.bio} disabled={saving} onChange={e => change({ bio: e.target.value })} />
            <p className="mt-1.5 text-[12.5px] text-muted">First name only, no company names and no links.</p>
          </div>
          <Trips choices={trips.choices} value={draft.tripIds} disabled={saving} onChange={tripIds => change({ tripIds })} />
        </form>
      </PageBody>
    </>
  )
}

/** The attached pages in the order of the profile, and a list to attach another one from. */
function Trips({ choices, value, disabled, onChange }: {
  choices: GuideTripChoices['choices']; value: string[]; disabled: boolean; onChange: (ids: string[]) => void
}) {
  const attached = value.flatMap(id => choices.find(c => c.id === id) ?? [])
  const countries = [...new Set(choices.map(c => c.country))]
  const free = choices.filter(c => !value.includes(c.id))

  return (
    <section aria-label="Trips" className={`p-4 lg:p-5 ${CARD}`}>
      <h2 className={SECTION_TITLE}>Trips</h2>
      {attached.length === 0
        ? <p className="mt-2 text-[13.5px] text-muted">None attached. The profile then shows the public pages that name this guide.</p>
        : (
          <ul aria-label="Attached trips" className="mt-2 divide-y divide-line">
            {attached.map(trip => (
              <li key={trip.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[13.5px] text-primary">
                <span className="min-w-0 flex-1">{trip.title} <span className="break-all text-muted">{trip.path}</span></span>
                {!trip.visible && <StateBadge off>Hidden page</StateBadge>}
                <Button size="sm" disabled={disabled} aria-label={`Remove ${trip.title}`} onClick={() => onChange(value.filter(id => id !== trip.id))}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
      <label htmlFor="attach-trip" className={`mt-4 ${SMALL_LABEL}`}>Attach a trip</label>
      <select
        id="attach-trip" className={INPUT} value="" disabled={disabled || value.length >= GUIDE_TRIPS_MAX}
        onChange={e => { if (e.target.value !== '') onChange([...value, e.target.value]) }}
      >
        <option value="">Choose a page…</option>
        {countries.map(country => (
          <optgroup key={country} label={country}>
            {free.filter(c => c.country === country).map(c => <option key={c.id} value={c.id}>{c.title}{c.visible ? '' : ' (hidden)'}</option>)}
          </optgroup>
        ))}
      </select>
      <p className="mt-1.5 text-[12.5px] text-muted">A hidden page appears on the profile once it is public.</p>
    </section>
  )
}
