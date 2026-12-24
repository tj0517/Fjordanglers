'use client'

/**
 * The page's own fields in /admin/pages (FA-7.02): SEO, H1, hero description, hero gallery, CTA and
 * whether the page is visible. The server validates (src/lib/landing/editor.ts) and its messages
 * come back keyed by field.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Counter, FieldLabel, Hint, RED, SelectInput, TextArea, TextInput } from '../editor-fields'
import { LANDING_HERO_STYLES, type LandingHeroStyle } from '@fa/db/shared/landing/page'
import { redirectText } from '@fa/db/shared/landing/page-tree'
import { useLockedAction } from '../use-locked-action'
import {
  CTA_LABEL_MAX,
  H1_MAX,
  HERO_DESCRIPTION_MAX,
  HERO_GALLERY_MAX,
  META_DESCRIPTION_MAX,
  META_TITLE_MAX,
  type FieldErrors,
  type LandingPagePayload,
} from '@fa/db/shared/landing/editor'
import { PhotoField, type PhotoValue } from './photo-field'
import { useCms } from './cms-context'

type Values = Omit<LandingPagePayload, 'heroGallery' | 'cta2Label' | 'cta2Href' | 'backHref' | 'heroStyle'> & { heroGallery: (PhotoValue | null)[]; cta2Label: string; cta2Href: string; backHref: string; heroStyle: LandingHeroStyle; showOnTripsMap?: boolean }

const smallButton = 'px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30 disabled:cursor-not-allowed'
const smallButtonStyle = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }

/**
 * `experienceId` (FA-7.13): set for an offer's CMS page. Its visibility is the switch "On the site: old /
 * new" in the experience panel, never this form — the checkbox gives way to a note with a link there, and
 * the server keeps the stored value whatever the form sends (`saveLandingPage`, tj 2026-12-16).
 * `visibleIn` (FA-A.31): where a page is published — this form; the button on the new panel's page screen;
 * or, for the old panel's view of a page linked to an offer, the new panel. Only the first sends the value.
 * `redirectPath`: where the address of an offer's page leads now; there is no switch meanwhile.
 */
export function LandingPageForm({ pageId, initial, experienceId = null, visibleIn = 'form', redirectPath, isRegionPage = false }: { pageId: string; initial: Values; experienceId?: string | null; visibleIn?: 'form' | 'page' | 'new-panel'; redirectPath?: string; isRegionPage?: boolean }) {
  const { actions: { saveLandingPage }, links } = useCms()
  const router = useRouter()
  const [values, setValues] = useState<Values>(initial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()

  const set = <K extends keyof Values>(key: K, v: Values[K]) => setValues(prev => ({ ...prev, [key]: v }))
  const gallery = values.heroGallery

  function moveGallery(i: number, d: -1 | 1) {
    const next = [...gallery]
    const [p] = next.splice(i, 1)
    if (p === undefined) return
    next.splice(i + d, 0, p)
    set('heroGallery', next)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    setFormError(null)
    const missing = gallery.findIndex(p => p == null)
    if (missing >= 0) {
      setErrors({ [`heroGallery.${missing}`]: 'Upload or choose a photo here, or remove this slot.' })
      return
    }
    run(async () => {
      const result = await saveLandingPage(pageId, {
        ...values,
        visible: visibleIn === 'form' ? values.visible : undefined,
        heroGallery: gallery.filter((p): p is PhotoValue => p != null),
        showOnTripsMap: isRegionPage ? values.showOnTripsMap : undefined,
      })
      if (!result.success) {
        setErrors(result.fieldErrors ?? {})
        setFormError(result.error)
        return
      }
      setErrors({})
      setMessage(result.changed ? 'Saved. The public page shows the change now.' : 'Nothing was changed.')
      router.refresh()
    })
  }

  const text = (key: 'metaTitle' | 'metaDescription' | 'h1' | 'ctaLabel' | 'ctaHref' | 'cta2Label' | 'cta2Href' | 'backHref', label: string, max: number | null, hint?: string, required = false) => (
    <div>
      <FieldLabel htmlFor={`page-${key}`} required={required}>{label}</FieldLabel>
      <TextInput id={`page-${key}`} value={values[key]} invalid={errors[key] != null} onChange={e => set(key, e.target.value)} />
      {max != null && <Counter id={`page-${key}-count`} value={values[key]} max={max} />}
      {hint != null && <Hint>{hint}</Hint>}
      {errors[key] != null && <p className="mt-1 text-xs f-body" data-field-error style={{ color: RED }}>{errors[key]}</p>}
    </div>
  )

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" data-testid="landing-page-form">
      <section className="flex flex-col gap-5">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] f-body" style={{ color: '#0A2E4D' }}>Visibility</h2>
        {redirectPath != null ? (
          <p className="text-sm f-body" style={{ color: '#0A2E4D' }}>{redirectText(redirectPath)}</p>
        ) : experienceId != null ? (
          <p className="text-sm f-body" style={{ color: '#0A2E4D' }} data-testid="page-visible-experience">
            This is an offer’s page: it is switched between the old and the new look{' '}
            {links.offerSwitch != null
              ? <>in the <a href={links.offerSwitch.replace('{offer}', experienceId)} className="underline font-semibold">experience panel</a>.</>
              : 'with “On the site”, at the top of this page.'}
          </p>
        ) : visibleIn !== 'form' ? (
          <p className="text-sm f-body" style={{ color: '#0A2E4D' }}>
            {visibleIn === 'page' ? 'This page is published and hidden with the button at the top.' : 'This page is linked to an offer: it is published and hidden in the new panel.'}
          </p>
        ) : (
          <label className="inline-flex items-center gap-3 text-sm f-body" style={{ color: '#0A2E4D' }}>
            <input type="checkbox" checked={values.visible} onChange={e => set('visible', e.target.checked)} data-testid="page-visible" />
            <span><strong>Page is public.</strong> Unticked, the page answers 404 to everyone; admins still see it in the preview.</span>
          </label>
        )}
        {isRegionPage && (
          <label className="inline-flex items-center gap-3 text-sm f-body" style={{ color: '#0A2E4D' }}>
            <input type="checkbox" checked={values.showOnTripsMap ?? false} onChange={e => set('showOnTripsMap', e.target.checked)} data-testid="page-show-on-trips-map" />
            <span><strong>Show as region on /trips.</strong> Shows this region&apos;s card and map area on the /trips listing. The region&apos;s individual offers are hidden from the list and the map while this is on.</span>
          </label>
        )}
      </section>

      <section className="flex flex-col gap-5">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] f-body" style={{ color: '#0A2E4D' }}>Search engines</h2>
        {text('metaTitle', 'SEO title', META_TITLE_MAX, 'The title in Google results and the browser tab.', true)}
        {text('metaDescription', 'SEO description', META_DESCRIPTION_MAX, 'The two lines under the title in Google results.', true)}
      </section>

      <section className="flex flex-col gap-5">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] f-body" style={{ color: '#0A2E4D' }}>Hero</h2>
        <div data-testid="page-hero-style">
          <FieldLabel htmlFor="page-heroStyle">Hero style</FieldLabel>
          <SelectInput id="page-heroStyle" value={values.heroStyle} onChange={e => set('heroStyle', LANDING_HERO_STYLES.find(s => s === e.target.value) ?? 'gallery')}>
            <option value="gallery">Gallery — title over the photo gallery (trip pages)</option>
            <option value="full_bleed">Full-bleed — the first hero photo across the page, title on it (overview pages)</option>
          </SelectInput>
          <Hint>Full-bleed uses the first photo below and its crop point; there is no back button above the title.</Hint>
          {errors.heroStyle != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{errors.heroStyle}</p>}
        </div>
        {text('h1', 'H1', H1_MAX, undefined, true)}
        <div>
          <FieldLabel htmlFor="page-heroDescription">Hero description</FieldLabel>
          <TextArea id="page-heroDescription" rows={4} value={values.heroDescription} invalid={errors.heroDescription != null} onChange={e => set('heroDescription', e.target.value)} />
          <Counter id="page-heroDescription-count" value={values.heroDescription} max={HERO_DESCRIPTION_MAX} />
          {errors.heroDescription != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{errors.heroDescription}</p>}
        </div>

        <div data-testid="hero-gallery">
          <div className="flex items-baseline justify-between gap-3">
            <FieldLabel>Hero gallery</FieldLabel>
            <span className="text-xs f-body tabular-nums" style={{ color: 'rgba(10,46,77,0.45)' }}>{gallery.length} / {HERO_GALLERY_MAX}</span>
          </div>
          <Hint>The first photo is the big one. Every photo needs alt text.</Hint>
          <ol className="flex flex-col gap-4 mt-3">
            {gallery.map((p, i) => (
              <li key={p?.path ?? `empty-${i}`} className="flex flex-col gap-2">
                <PhotoField
                  label={i === 0 ? 'Photo 1 (big)' : `Photo ${i + 1}`}
                  value={p}
                  onChange={v => set('heroGallery', gallery.map((x, idx) => (idx === i ? v : x)))}
                  onRemove={() => set('heroGallery', gallery.filter((_, idx) => idx !== i))}
                  errors={errors}
                  errorKey={`heroGallery.${i}`}
                />
                <div className="flex gap-2">
                  <button type="button" className={smallButton} style={smallButtonStyle} disabled={i === 0} onClick={() => moveGallery(i, -1)}>Move up</button>
                  <button type="button" className={smallButton} style={smallButtonStyle} disabled={i === gallery.length - 1} onClick={() => moveGallery(i, 1)}>Move down</button>
                </div>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className={`${smallButton} mt-3`}
            style={smallButtonStyle}
            disabled={gallery.length >= HERO_GALLERY_MAX}
            onClick={() => set('heroGallery', [...gallery, null])}
          >
            Add photo
          </button>
          {errors.heroGallery != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{errors.heroGallery}</p>}
        </div>
      </section>

      <section className="flex flex-col gap-5">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] f-body" style={{ color: '#0A2E4D' }}>Button</h2>
        {text('ctaLabel', 'Button text', CTA_LABEL_MAX, 'Leave both empty for no button.')}
        {text('ctaHref', 'Button link', null, 'A site path (/iceland), an anchor on this page (#inquiry) or an https:// address.')}
      </section>

      <section className="flex flex-col gap-5" data-testid="page-second-button">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] f-body" style={{ color: '#0A2E4D' }}>Second button</h2>
        {text('cta2Label', 'Second button text', CTA_LABEL_MAX, 'A lighter button next to the first one, e.g. "Book a call". Leave both empty for none.')}
        {text('cta2Href', 'Second button link', null, 'A site path, an anchor on this page (#ask) or an https:// address.')}
      </section>

      <section className="flex flex-col gap-5" data-testid="page-back-link">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] f-body" style={{ color: '#0A2E4D' }}>Back button</h2>
        {text('backHref', 'Back button link', null, 'Where "← <hub>" above the title leads, e.g. /iceland/trips. Empty = no back button.')}
      </section>

      {formError != null && (
        <p role="alert" data-testid="form-error" className="text-sm f-body px-4 py-3 rounded-2xl" style={{ background: 'rgba(179,38,30,0.08)', color: RED }}>
          {formError}
        </p>
      )}
      {message != null && <p role="status" className="text-sm f-body" style={{ color: '#1F6B3A' }}>{message}</p>}

      <div>
        <button
          type="submit"
          disabled={isPending}
          className="px-6 py-3 rounded-2xl text-sm font-semibold f-body transition-all hover:brightness-90 disabled:opacity-40"
          style={{ background: '#0A2E4D', color: '#F8FAFB' }}
        >
          {isPending ? 'Saving…' : 'Save page'}
        </button>
      </div>
    </form>
  )
}
