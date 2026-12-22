'use client'

import { useState, useTransition } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { createBetaGuide, type BetaGuidePayload, type GuideGalleryImage } from '@/actions/admin'
import { suggestGuideSlug, validateGuideSlug } from '@fa/db/shared/guides/slug'
import ImageUpload from '@/components/admin/image-upload'
import MultiImageUpload from '@/components/admin/multi-image-upload'
import { Check, ExternalLink, Info, Loader2, Plus } from 'lucide-react'

// ─── Constants ────────────────────────────────────────────────────────────────

import { COUNTRIES } from '@fa/db/shared/countries'
import { FISH_ALL } from '@fa/db/shared/fish'
import { GUIDE_LANGUAGES } from '@fa/db/shared/guides/languages'
import { LANDSCAPE_LIBRARY } from '@/lib/landscapes'

const ALL_FISH = [...FISH_ALL]

// ─── Micro-components ─────────────────────────────────────────────────────────

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block text-xs font-semibold uppercase tracking-[0.16em] mb-2 f-body" style={{ color: 'rgba(10,46,77,0.55)' }}>
      {children}
      {required === true && <span className="ml-1" style={{ color: '#E67E50' }}>*</span>}
    </label>
  )
}

function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className="w-full px-4 py-3 rounded-2xl text-sm f-body outline-none transition-all"
      style={{
        background: '#F3EDE4',
        border: '1.5px solid rgba(10,46,77,0.1)',
        color: '#0A2E4D',
        ...(props.style ?? {}),
      }}
      onFocus={e => { e.currentTarget.style.borderColor = '#E67E50' }}
      onBlur={e => { e.currentTarget.style.borderColor = 'rgba(10,46,77,0.1)' }}
    />
  )
}

function TextAreaInput(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className="w-full px-4 py-3 rounded-2xl text-sm f-body outline-none transition-all resize-none"
      style={{
        background: '#F3EDE4',
        border: '1.5px solid rgba(10,46,77,0.1)',
        color: '#0A2E4D',
        ...(props.style ?? {}),
      }}
      onFocus={e => { e.currentTarget.style.borderColor = '#E67E50' }}
      onBlur={e => { e.currentTarget.style.borderColor = 'rgba(10,46,77,0.1)' }}
    />
  )
}

function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className="w-full px-4 py-3 rounded-2xl text-sm f-body outline-none transition-all appearance-none cursor-pointer"
      style={{
        background: '#F3EDE4',
        border: '1.5px solid rgba(10,46,77,0.1)',
        color: '#0A2E4D',
        ...(props.style ?? {}),
      }}
      onFocus={e => { e.currentTarget.style.borderColor = '#E67E50' }}
      onBlur={e => { e.currentTarget.style.borderColor = 'rgba(10,46,77,0.1)' }}
    />
  )
}

function PillToggle({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-xs font-medium px-3 py-1.5 rounded-full transition-all f-body"
      style={
        active
          ? { background: '#0A2E4D', color: '#fff' }
          : { background: 'rgba(10,46,77,0.06)', color: 'rgba(10,46,77,0.55)' }
      }
    >
      {label}
    </button>
  )
}

function SectionDivider({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-4 my-6">
      <div className="flex-1 h-px" style={{ background: 'rgba(10,46,77,0.08)' }} />
      <p className="text-[10px] uppercase tracking-[0.22em] font-semibold f-body" style={{ color: 'rgba(10,46,77,0.35)' }}>
        {title}
      </p>
      <div className="flex-1 h-px" style={{ background: 'rgba(10,46,77,0.08)' }} />
    </div>
  )
}

// ─── Types ────────────────────────────────────────────────────────────────────

/** Pre-filled values when creating a listing from a lead application. */
type GuideFormDefaults = {
  full_name?: string
  country?: string
  city?: string
  bio?: string
  languages?: string[]
  fish_expertise?: string[]
  years_experience?: string     // numeric string, e.g. "10"
  instagram_url?: string
  youtube_url?: string
  /**
   * Stored as guides.invite_email — the guide's contact e-mail. It binds no account (FA-M.08);
   * it prefills the invite link on the guide page. Pre-filled from lead, editable.
   */
  invite_email?: string
  pricing_model?: 'flat_fee' | 'commission'
}

type Props = {
  /** Pre-fills the form fields. */
  defaultValues?: GuideFormDefaults
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Normalise country value from lead form to the admin form's allowed list. */
function normaliseCountry(raw: string | undefined): string {
  if (raw == null) return COUNTRIES[0]
  const match = COUNTRIES.find(c => c.toLowerCase() === raw.toLowerCase())
  return match ?? COUNTRIES[0]
}

// ─── Main form ────────────────────────────────────────────────────────────────

export default function CreateGuideForm({ defaultValues }: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  // ── Form state — initialised from defaultValues if provided ────────────────
  const [fullName, setFullName]           = useState(defaultValues?.full_name ?? '')
  const [country, setCountry]             = useState<string>(normaliseCountry(defaultValues?.country))
  // The slug follows name + country until the admin edits it by hand.
  const [slug, setSlug]                   = useState(() => suggestGuideSlug(defaultValues?.full_name ?? '', normaliseCountry(defaultValues?.country)))
  const [slugTouched, setSlugTouched]     = useState(false)
  const [city, setCity]                   = useState(defaultValues?.city ?? '')
  const [bio, setBio]                     = useState(defaultValues?.bio ?? '')
  const [languages, setLanguages]         = useState<string[]>(defaultValues?.languages?.length ? defaultValues.languages : ['English'])
  const [fishExpertise, setFishExpertise] = useState<string[]>(defaultValues?.fish_expertise ?? [])
  const [yearsExp, setYearsExp]           = useState(defaultValues?.years_experience ?? '')
  const [avatarUrl, setAvatarUrl]           = useState('')
  const [coverUrl, setCoverUrl]             = useState('')
  const [galleryImages, setGalleryImages]   = useState<GuideGalleryImage[]>([])
  const [landscapeUrl,  setLandscapeUrl]    = useState<string>('')
  const [landscapeTab,  setLandscapeTab]    = useState<'library' | 'upload'>('library')
  const [instagramUrl, setInstagramUrl]     = useState(defaultValues?.instagram_url ?? '')
  const [youtubeUrl, setYoutubeUrl]       = useState(defaultValues?.youtube_url ?? '')
  const [inviteEmail, setInviteEmail]     = useState(defaultValues?.invite_email ?? '')
  const [pricingModel, setPricingModel]   = useState<'flat_fee' | 'commission'>(defaultValues?.pricing_model ?? 'commission')
  const [termsConfirmed, setTermsConfirmed] = useState(false)
  const [error, setError]                 = useState<string | null>(null)
  const [success, setSuccess]             = useState(false)
  const [createdId, setCreatedId]         = useState<string | null>(null)

  // ── Toggle helpers ─────────────────────────────────────────────────────────
  const toggleLanguage = (lang: string) =>
    setLanguages(prev => prev.includes(lang) ? prev.filter(l => l !== lang) : [...prev, lang])

  const toggleFish = (fish: string) =>
    setFishExpertise(prev => prev.includes(fish) ? prev.filter(f => f !== fish) : [...prev, fish])

  // ── Reset helper ───────────────────────────────────────────────────────────
  const resetForm = () => {
    setFullName('')
    setSlug('')
    setSlugTouched(false)
    setCity('')
    setBio('')
    setLanguages(['English'])
    setFishExpertise([])
    setYearsExp('')
    setAvatarUrl('')
    setCoverUrl('')
    setGalleryImages([])
    setLandscapeUrl('')
    setLandscapeTab('library')
    setInstagramUrl('')
    setYoutubeUrl('')
    setPricingModel('commission')
    setTermsConfirmed(false)
    setSuccess(false)
    setCreatedId(null)
    setError(null)
  }

  // ── Submit ─────────────────────────────────────────────────────────────────
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isPending) return
    setError(null)

    if (fullName.trim() === '') { setError('Full name is required.'); return }
    const slugError = validateGuideSlug(slug)
    if (slugError != null) { setError(slugError); return }
    if (fishExpertise.length === 0) { setError('Select at least one fish species.'); return }
    if (languages.length === 0) { setError('Select at least one language.'); return }

    const payload: BetaGuidePayload = {
      full_name:        fullName,
      slug:             slug.trim(),
      country,
      city:             city || undefined,
      bio:              bio || undefined,
      languages,
      fish_expertise:   fishExpertise,
      years_experience: yearsExp !== '' ? parseInt(yearsExp, 10) : null,
      avatar_url:       avatarUrl || undefined,
      cover_url:        coverUrl || undefined,
      landscape_url:    landscapeUrl || null,
      gallery_images:   galleryImages.length > 0 ? galleryImages : undefined,
      instagram_url:    instagramUrl || undefined,
      youtube_url:      youtubeUrl || undefined,
      pricing_model:    pricingModel,
      // Contact e-mail; prefills the invite link (binds no account — FA-M.08)
      invite_email:     inviteEmail.trim() || undefined,
    }

    startTransition(async () => {
      const result = await createBetaGuide(payload)
      if ('error' in result) {
        setError(result.error)
      } else {
        setSuccess(true)
        setCreatedId(result.guideId)
      }
    })
  }

  // ── Success state ──────────────────────────────────────────────────────────
  if (success && createdId != null) {
    return (
      <div
        className="max-w-[600px] mx-auto text-center px-8 py-16 rounded-3xl"
        style={{
          background: '#FDFAF7',
          border: '1px solid rgba(10,46,77,0.07)',
          boxShadow: '0 2px 32px rgba(10,46,77,0.06)',
        }}
      >
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6"
          style={{ background: 'rgba(74,222,128,0.1)', border: '1.5px solid rgba(74,222,128,0.25)' }}
        >
          <Check size={24} strokeWidth={2.5} style={{ color: '#16A34A' }} />
        </div>

        <p className="text-[11px] uppercase tracking-[0.22em] mb-2 f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>
          Listing created
        </p>
        <h2 className="text-[#0A2E4D] text-2xl font-bold f-display mb-3">
          <span style={{ fontStyle: 'italic' }}>{fullName}</span> is live!
        </h2>
        <p className="text-[#0A2E4D]/45 text-sm f-body mb-8 leading-relaxed">
          The beta guide listing is now publicly visible on <strong>/guides</strong>.
        </p>

        <div className="flex items-center justify-center gap-3 flex-wrap">
          <a
            href={`/guides/${createdId}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-white text-sm font-semibold px-5 py-2.5 rounded-full transition-all hover:brightness-110 f-body"
            style={{ background: '#E67E50' }}
          >
            <ExternalLink size={13} strokeWidth={1.8} />
            View public listing
          </a>
          <button
            type="button"
            onClick={resetForm}
            className="text-sm font-semibold px-5 py-2.5 rounded-full transition-all f-body hover:brightness-95"
            style={{ background: 'rgba(10,46,77,0.07)', color: '#0A2E4D' }}
          >
            Create another
          </button>
          <button
            type="button"
            onClick={() => router.push('/admin/guides')}
            className="text-sm f-body transition-colors hover:text-[#E67E50]"
            style={{ color: 'rgba(10,46,77,0.45)' }}
          >
            All guides →
          </button>
        </div>
      </div>
    )
  }

  // ── Form ───────────────────────────────────────────────────────────────────
  return (
    <form onSubmit={handleSubmit} className="max-w-[720px]">

      {/* Error banner */}
      {error != null && (
        <div
          className="flex items-start gap-3 px-5 py-4 rounded-2xl mb-6 f-body text-sm"
          style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.18)', color: '#DC2626' }}
        >
          <Info size={16} strokeWidth={1.5} className="flex-shrink-0 mt-0.5" />
          {error}
        </div>
      )}

      {/* ── BASIC INFO ──────────────────────────────────────────── */}
      <div
        className="p-8 mb-5 rounded-3xl"
        style={{
          background: '#FDFAF7',
          border: '1px solid rgba(10,46,77,0.07)',
          boxShadow: '0 2px 16px rgba(10,46,77,0.04)',
        }}
      >
        <h3 className="text-[#0A2E4D] text-base font-bold f-display mb-6">Basic Info</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Full name */}
          <div className="md:col-span-2">
            <FieldLabel required>Full name</FieldLabel>
            <TextInput
              type="text"
              value={fullName}
              onChange={e => {
                setFullName(e.target.value)
                if (!slugTouched) setSlug(suggestGuideSlug(e.target.value, country))
              }}
              placeholder="e.g. Bjørn Eriksen"
              required
            />
          </div>

          {/* Slug */}
          <div className="md:col-span-2">
            <FieldLabel required>Profile slug</FieldLabel>
            <TextInput
              type="text"
              value={slug}
              onChange={e => { setSlugTouched(true); setSlug(e.target.value) }}
              placeholder="e.g. bjorn-eriksen-norway"
              required
            />
            <p className="text-[#0A2E4D]/40 text-xs f-body mt-2">
              The public profile URL: /guides/{slug.trim() !== '' ? slug.trim() : 'your-slug'}. Suggested from name and country.
              It cannot be changed while the guide is active.
            </p>
          </div>

          {/* Country */}
          <div>
            <FieldLabel required>Country</FieldLabel>
            <SelectInput
              value={country}
              onChange={e => {
                setCountry(e.target.value)
                if (!slugTouched) setSlug(suggestGuideSlug(fullName, e.target.value))
              }}
            >
              {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
            </SelectInput>
          </div>

          {/* City */}
          <div>
            <FieldLabel>City / Region</FieldLabel>
            <TextInput
              type="text"
              value={city}
              onChange={e => setCity(e.target.value)}
              placeholder="e.g. Tromsø"
            />
          </div>

          {/* Years experience */}
          <div>
            <FieldLabel>Years of experience</FieldLabel>
            <TextInput
              type="number"
              min="0"
              max="70"
              value={yearsExp}
              onChange={e => setYearsExp(e.target.value)}
              placeholder="e.g. 15"
            />
          </div>

          {/* Pricing model */}
          <div>
            <FieldLabel required>Pricing model</FieldLabel>
            <SelectInput
              value={pricingModel}
              onChange={e => setPricingModel(e.target.value as 'flat_fee' | 'commission')}
            >
              <option value="commission">Commission (10% per booking)</option>
              <option value="flat_fee">Flat fee (€29/month)</option>
            </SelectInput>
          </div>

          {/* Contact e-mail — prefills the invite link; binds no account (FA-M.08) */}
          <div className="md:col-span-2">
            <FieldLabel>Guide&apos;s email</FieldLabel>
            <TextInput
              type="email"
              value={inviteEmail}
              onChange={e => setInviteEmail(e.target.value)}
              placeholder="guide@email.com"
            />
            <p className="mt-1.5 text-[11px] f-body leading-relaxed" style={{ color: 'rgba(10,46,77,0.38)' }}>
              The guide&apos;s contact e-mail: assignment e-mails go here, and it prefills the invite link on the guide page. It does not link an account — guides get access only through an invite link.
            </p>
          </div>

          {/* Bio */}
          <div className="md:col-span-2">
            <FieldLabel>Bio</FieldLabel>
            <TextAreaInput
              rows={4}
              value={bio}
              onChange={e => setBio(e.target.value)}
              placeholder="Describe the guide's background, style and what makes their trips special…"
            />
          </div>
        </div>
      </div>

      {/* ── EXPERTISE ───────────────────────────────────────────── */}
      <div
        className="p-8 mb-5 rounded-3xl"
        style={{
          background: '#FDFAF7',
          border: '1px solid rgba(10,46,77,0.07)',
          boxShadow: '0 2px 16px rgba(10,46,77,0.04)',
        }}
      >
        <h3 className="text-[#0A2E4D] text-base font-bold f-display mb-1">Fish Expertise</h3>
        <p className="text-[#0A2E4D]/40 text-xs f-body mb-5">Select all species this guide specialises in</p>

        <div className="flex flex-wrap gap-2">
          {ALL_FISH.map(fish => (
            <PillToggle
              key={fish}
              label={fish}
              active={fishExpertise.includes(fish)}
              onClick={() => toggleFish(fish)}
            />
          ))}
        </div>

        {fishExpertise.length > 0 && (
          <p className="mt-3 text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>
            {fishExpertise.length} selected: {fishExpertise.join(', ')}
          </p>
        )}

        <SectionDivider title="Languages" />

        <p className="text-[#0A2E4D]/40 text-xs f-body mb-4">Languages the guide speaks</p>
        <div className="flex flex-wrap gap-2">
          {GUIDE_LANGUAGES.map(lang => (
            <PillToggle
              key={lang}
              label={lang}
              active={languages.includes(lang)}
              onClick={() => toggleLanguage(lang)}
            />
          ))}
        </div>
      </div>

      {/* ── PHOTOS ──────────────────────────────────────────────── */}
      <div
        className="p-8 mb-5 rounded-3xl"
        style={{
          background: '#FDFAF7',
          border: '1px solid rgba(10,46,77,0.07)',
          boxShadow: '0 2px 16px rgba(10,46,77,0.04)',
        }}
      >
        <h3 className="text-[#0A2E4D] text-base font-bold f-display mb-1">Photos</h3>
        <p className="text-[#0A2E4D]/40 text-xs f-body mb-6">
          Uploaded to Supabase Storage and served over CDN. JPEG, PNG or WebP · max 5 MB each.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          {/* Cover photo — landscape */}
          <div>
            <ImageUpload
              label="Cover photo"
              aspect="wide"
              cropAspect={16 / 9}
              currentUrl={coverUrl || null}
              onUpload={url => setCoverUrl(url)}
              hint="Landscape — crop to 16:9 before upload"
            />
          </div>

          {/* Avatar — square */}
          <div>
            <ImageUpload
              label="Avatar / Profile photo"
              aspect="square"
              cropAspect={1}
              currentUrl={avatarUrl || null}
              onUpload={url => setAvatarUrl(url)}
              hint="Square headshot — crop to 1:1 before upload"
            />
          </div>
        </div>

        {/* Gallery — multi-photo */}
        <MultiImageUpload
          label="Gallery photos"
          max={5}
          onChange={setGalleryImages}
        />
      </div>

      {/* ── HERO LANDSCAPE ──────────────────────────────────────── */}
      <div
        className="p-8 mb-5 rounded-3xl"
        style={{
          background: '#FDFAF7',
          border: '1px solid rgba(10,46,77,0.07)',
          boxShadow: '0 2px 16px rgba(10,46,77,0.04)',
        }}
      >
        <h3 className="text-[#0A2E4D] text-base font-bold f-display mb-1">Hero Background</h3>
        <p className="text-[#0A2E4D]/40 text-xs f-body mb-5">
          Full-width landscape shown behind the guide&apos;s profile header. Pick from our library or upload your own.
        </p>

        {/* Tabs */}
        <div className="flex gap-1 mb-5 p-1 rounded-2xl" style={{ background: 'rgba(10,46,77,0.05)', width: 'fit-content' }}>
          {(['library', 'upload'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              onClick={() => setLandscapeTab(tab)}
              className="px-5 py-2 rounded-xl text-sm font-semibold f-body transition-all capitalize"
              style={landscapeTab === tab
                ? { background: '#fff', color: '#0A2E4D', boxShadow: '0 1px 4px rgba(10,46,77,0.12)' }
                : { color: 'rgba(10,46,77,0.45)' }
              }
            >
              {tab === 'library' ? 'Pick from library' : 'Upload my own'}
            </button>
          ))}
        </div>

        {landscapeTab === 'library' && (
          <div className="grid grid-cols-3 gap-3">
            {LANDSCAPE_LIBRARY.map(url => {
              const selected = landscapeUrl === url
              return (
                <button
                  key={url}
                  type="button"
                  onClick={() => setLandscapeUrl(url)}
                  className="relative overflow-hidden transition-all"
                  style={{
                    height: '100px',
                    borderRadius: '12px',
                    border: selected ? '2.5px solid #E67E50' : '2px solid rgba(10,46,77,0.1)',
                    boxShadow: selected ? '0 0 0 3px rgba(230,126,80,0.2)' : 'none',
                  }}
                >
                  <Image src={url} alt="" fill className="object-cover" />
                  {selected && (
                    <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(230,126,80,0.25)' }}>
                      <div className="w-[22px] h-[22px] rounded-full flex items-center justify-center" style={{ background: 'rgba(230,126,80,0.9)' }}>
                        <Check size={13} strokeWidth={2.5} style={{ color: 'white' }} />
                      </div>
                    </div>
                  )}
                </button>
              )
            })}
            {/* None / auto-assign option */}
            <button
              type="button"
              onClick={() => setLandscapeUrl('')}
              className="flex flex-col items-center justify-center gap-1 transition-all"
              style={{
                height: '100px',
                borderRadius: '12px',
                border: landscapeUrl === '' ? '2.5px solid #E67E50' : '2px dashed rgba(10,46,77,0.15)',
                background: 'rgba(10,46,77,0.03)',
              }}
            >
              <span className="text-lg">✕</span>
              <span className="text-[11px] f-body font-medium" style={{ color: 'rgba(10,46,77,0.4)' }}>Auto-assign</span>
            </button>
          </div>
        )}

        {landscapeTab === 'upload' && (
          <div>
            <ImageUpload
              label="Hero landscape"
              currentUrl={landscapeUrl || null}
              aspect="wide"
              cropAspect={16 / 9}
              onUpload={url => { setLandscapeUrl(url); setLandscapeTab('library') }}
              hint="Landscape — crop to 16:9 · min 2400px wide recommended"
            />
          </div>
        )}
      </div>

      {/* ── SOCIAL LINKS ────────────────────────────────────────── */}
      <div
        className="p-8 mb-6 rounded-3xl"
        style={{
          background: '#FDFAF7',
          border: '1px solid rgba(10,46,77,0.07)',
          boxShadow: '0 2px 16px rgba(10,46,77,0.04)',
        }}
      >
        <h3 className="text-[#0A2E4D] text-base font-bold f-display mb-1">Social Links</h3>
        <p className="text-[#0A2E4D]/40 text-xs f-body mb-5">Optional — shown on the guide&apos;s public profile</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <FieldLabel>Instagram handle or URL</FieldLabel>
            <TextInput
              type="text"
              value={instagramUrl}
              onChange={e => setInstagramUrl(e.target.value)}
              placeholder="@bjorneriksen or full URL"
            />
          </div>

          <div>
            <FieldLabel>YouTube channel URL</FieldLabel>
            <TextInput
              type="url"
              value={youtubeUrl}
              onChange={e => setYoutubeUrl(e.target.value)}
              placeholder="https://youtube.com/@channel"
            />
          </div>
        </div>
      </div>

      {/* ── TERMS CONFIRMATION ──────────────────────────────────── */}
      <div
        className="p-6 mb-5 rounded-3xl"
        style={{
          background: '#FDFAF7',
          border: '1px solid rgba(10,46,77,0.07)',
          boxShadow: '0 2px 16px rgba(10,46,77,0.04)',
        }}
      >
        <label className="flex items-start gap-3 cursor-pointer select-none">
          <span className="relative flex-shrink-0 mt-0.5">
            <input
              type="checkbox"
              checked={termsConfirmed}
              onChange={e => setTermsConfirmed(e.target.checked)}
              className="sr-only"
            />
            <span
              className="flex items-center justify-center w-[18px] h-[18px] rounded-[5px] border-[1.5px] transition-all"
              style={{
                background: termsConfirmed ? '#E67E50' : '#F3EDE4',
                borderColor: termsConfirmed ? '#E67E50' : 'rgba(10,46,77,0.2)',
              }}
            >
              {termsConfirmed && (
                <Check size={10} strokeWidth={1.8} style={{ color: 'white' }} />
              )}
            </span>
          </span>
          <span className="text-sm f-body leading-relaxed" style={{ color: 'rgba(10,46,77,0.65)' }}>
            I confirm that{' '}
            <span className="font-semibold" style={{ color: '#0A2E4D' }}>
              {fullName.trim() !== '' ? fullName.trim() : 'the guide'}
            </span>{' '}
            has read and accepted the{' '}
            <a
              href="/legal/terms-of-service"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline underline-offset-2 transition-opacity hover:opacity-70"
              style={{ color: '#0A2E4D' }}
            >
              Terms of Service
            </a>
            {' '}and{' '}
            <a
              href="/legal/privacy-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline underline-offset-2 transition-opacity hover:opacity-70"
              style={{ color: '#0A2E4D' }}
            >
              Privacy Policy
            </a>
            , including the commission structure and payout terms.
          </span>
        </label>
      </div>

      {/* ── SUBMIT ──────────────────────────────────────────────── */}
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={isPending || !termsConfirmed}
          className="flex items-center gap-2 text-white text-sm font-semibold px-7 py-3.5 rounded-full transition-all hover:brightness-110 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed disabled:scale-100 f-body"
          style={{ background: '#E67E50' }}
        >
          {isPending ? (
            <>
              <Loader2 className="animate-spin" size={14} strokeWidth={2} />
              Creating listing…
            </>
          ) : (
            <>
              <Plus size={13} />
              Create Beta Listing
            </>
          )}
        </button>

        <p className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>
          Goes live on <span className="font-semibold" style={{ color: 'rgba(10,46,77,0.55)' }}>/guides</span> immediately
        </p>
      </div>
    </form>
  )
}
