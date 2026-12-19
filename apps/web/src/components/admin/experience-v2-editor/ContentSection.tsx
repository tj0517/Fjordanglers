'use client'

import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { saveExperienceV2Content, type ExperienceV2EditorData } from '@/actions/experience-pages'
import { LICENSE_MAX_LINKS, parseKm, parseWholeNumber, type DayScheduleItem, type LodgingItem } from '@fa/db/shared/experiences/v2-editor'
import { Field, NativeSelect, SaveBar, Section, toLines, useSave } from './fields'
import { SeasonPeriodsField, type SeasonPeriodDraft } from './SeasonPeriodsField'

interface ScheduleDraft { key: string; time: string; title: string; description: string }
interface LodgingDraft  { key: string; name: string; url: string; note: string }
interface LinkDraft     { key: string; label: string; url: string }

const kmText = (km: number | null) => (km == null ? '' : String(km))

export function ContentSection({ page }: { page: ExperienceV2EditorData['page'] }) {
  const [suitedFor,     setSuitedFor]     = useState(page.suitedFor.join('\n'))
  const [notSuitedFor,  setNotSuitedFor]  = useState(page.notSuitedFor.join('\n'))
  const [expectations,  setExpectations]  = useState(page.expectationsText ?? '')
  const [skillLevel,    setSkillLevel]    = useState(page.skillLevel == null ? '' : String(page.skillLevel))
  const [walkingMin,    setWalkingMin]    = useState(kmText(page.walkingKmMin))
  const [walkingMax,    setWalkingMax]    = useState(kmText(page.walkingKmMax))
  const [schedule,      setSchedule]      = useState<ScheduleDraft[]>(() => page.daySchedule.map((item, index) => ({
    key: `stored-${index}`, time: item.time, title: item.title, description: item.description ?? '',
  })))
  const [periods,       setPeriods]       = useState<SeasonPeriodDraft[]>(() => page.seasonPeriods.map((item, index) => ({
    key: `stored-${index}`, title: item.title, months: item.months, text: item.text,
  })))
  const [airport,       setAirport]       = useState(page.nearestAirport ?? '')
  const [lodging,       setLodging]       = useState<LodgingDraft[]>(() => page.suggestedLodging.map((item, index) => ({
    key: `stored-${index}`, name: item.name, url: item.url ?? '', note: item.note ?? '',
  })))
  const [hasLicense,    setHasLicense]    = useState(page.licenseInfo != null)
  const [licRequired,   setLicRequired]   = useState(page.licenseInfo?.required ?? true)
  // A legacy `buy_url` already arrives here as the first link (licenseInfoSchema, FA-1.62).
  const [licLinks,      setLicLinks]      = useState<LinkDraft[]>(() => (page.licenseInfo?.links ?? []).map((link, index) => ({
    key: `stored-${index}`, label: link.label ?? '', url: link.url,
  })))
  const [licPrice,      setLicPrice]      = useState(page.licenseInfo?.price_text ?? '')
  const [licSteps,      setLicSteps]      = useState((page.licenseInfo?.steps ?? []).join('\n'))
  const [tipGuidance,   setTipGuidance]   = useState(page.tipGuidanceText ?? '')
  const [weatherPolicy, setWeatherPolicy] = useState(page.weatherPolicyText ?? '')
  const [slaHours,      setSlaHours]      = useState(String(page.responseSlaHours))
  const [offerEta,      setOfferEta]      = useState(page.offerEtaText ?? '')
  const { pending, state, run, fail } = useSave()

  const patchSchedule = (key: string, change: Partial<ScheduleDraft>) =>
    setSchedule(current => current.map(row => (row.key === key ? { ...row, ...change } : row)))
  const patchLodging = (key: string, change: Partial<LodgingDraft>) =>
    setLodging(current => current.map(row => (row.key === key ? { ...row, ...change } : row)))
  const patchLink = (key: string, change: Partial<LinkDraft>) =>
    setLicLinks(current => current.map(row => (row.key === key ? { ...row, ...change } : row)))

  function save() {
    const walkingKmMin = walkingMin.trim() === '' ? null : parseKm(walkingMin)
    const walkingKmMax = walkingMax.trim() === '' ? null : parseKm(walkingMax)
    if ((walkingMin.trim() !== '' && walkingKmMin == null) || (walkingMax.trim() !== '' && walkingKmMax == null)) {
      return fail('Walking distance must be a number of km with at most one decimal')
    }

    const daySchedule: DayScheduleItem[] = schedule.map(row => ({ time: row.time, title: row.title, description: row.description }))

    const suggestedLodging: LodgingItem[] = lodging.map(row => ({
      name: row.name, url: row.url.trim() === '' ? null : row.url.trim(), note: row.note.trim() === '' ? null : row.note,
    }))

    const responseSlaHours = parseWholeNumber(slaHours)
    if (responseSlaHours == null) return fail('Response time must be a whole number of hours')

    run(() => saveExperienceV2Content(page.id, {
      suitedFor:         toLines(suitedFor),
      notSuitedFor:      toLines(notSuitedFor),
      expectationsText:  expectations,
      skillLevel:        skillLevel === '' ? null : parseWholeNumber(skillLevel),
      walkingKmMin,
      walkingKmMax,
      daySchedule,
      seasonPeriods:     periods.map(({ title, months, text }) => ({ title, months, text })),
      nearestAirport:    airport,
      suggestedLodging,
      licenseInfo:       hasLicense
        ? {
            required:   licRequired,
            // An untouched "+ licence link" row is not sent; a label without a URL is,
            // and the server says what is missing.
            links:      licLinks.filter(row => row.label.trim() !== '' || row.url.trim() !== '').map(row => ({ label: row.label, url: row.url.trim() })),
            steps:      toLines(licSteps),
            price_text: licPrice,
          }
        : null,
      tipGuidanceText:   tipGuidance,
      weatherPolicyText: weatherPolicy,
      responseSlaHours,
      offerEtaText:      offerEta,
    }))
  }

  return (
    <Section
      id="v2-content"
      title="Content"
      description="What the v2 page says in its own sections. An empty field means the section is not shown."
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Suited for — one per line" hint="Required for v2">
          <Textarea value={suitedFor} onChange={e => setSuitedFor(e.target.value)} placeholder={'you cast 12–15 m in wind\nyou can walk 8–15 km on rocks'} />
        </Field>
        <Field label="Not suited for — one per line">
          <Textarea value={notSuitedFor} onChange={e => setNotSuitedFor(e.target.value)} />
        </Field>
      </div>

      <Field label="Expectations" hint="Shown as a quote, e.g. no guarantee of a trophy fish">
        <Textarea value={expectations} onChange={e => setExpectations(e.target.value)} />
      </Field>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Field label="Skill level">
          <NativeSelect value={skillLevel} onChange={e => setSkillLevel(e.target.value)}>
            <option value="">Not set</option>
            {[1, 2, 3, 4, 5].map(level => <option key={level} value={level}>{level} / 5</option>)}
          </NativeSelect>
        </Field>
        <Field label="Walking km — min">
          <Input inputMode="decimal" value={walkingMin} onChange={e => setWalkingMin(e.target.value)} />
        </Field>
        <Field label="Walking km — max">
          <Input inputMode="decimal" value={walkingMax} onChange={e => setWalkingMax(e.target.value)} />
        </Field>
        <Field label="We answer within (hours)">
          <Input inputMode="numeric" value={slaHours} onChange={e => setSlaHours(e.target.value)} />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="f-body mb-1 text-xs font-semibold text-muted-foreground">Day schedule</legend>
        <p className="f-body -mt-1 text-xs text-muted-foreground">Time (optional), a short title in bold, and a sentence or two under it.</p>
        {schedule.map((row, index) => (
          <div key={row.key} className="grid grid-cols-[5rem_1fr_auto] items-start gap-2">
            <Input aria-label={`Schedule row ${index + 1} time`} placeholder="7:30" maxLength={20} value={row.time} onChange={e => patchSchedule(row.key, { time: e.target.value })} />
            <div className="flex min-w-0 flex-col gap-2">
              <Input aria-label={`Schedule row ${index + 1} title`} placeholder="Pickup & Briefing" maxLength={120} value={row.title} onChange={e => patchSchedule(row.key, { title: e.target.value })} />
              <Textarea
                aria-label={`Schedule row ${index + 1} description`}
                placeholder="Guide collects you from your hotel or the port and briefs you over coffee."
                maxLength={1500}
                className="min-h-16"
                value={row.description}
                onChange={e => patchSchedule(row.key, { description: e.target.value })}
              />
            </div>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove schedule row ${index + 1}`} onClick={() => setSchedule(current => current.filter(r => r.key !== row.key))}>
              <Trash2 />
            </Button>
          </div>
        ))}
        <div>
          <Button type="button" variant="outline" size="xs" onClick={() => setSchedule(current => [...current, { key: crypto.randomUUID(), time: '', title: '', description: '' }])}>
            <Plus /> schedule row
          </Button>
        </div>
      </fieldset>

      <SeasonPeriodsField value={periods} onChange={setPeriods} />

      <Field label="Nearest airport">
        <Input value={airport} onChange={e => setAirport(e.target.value)} placeholder="Queenstown (ZQN), 1 h from Wanaka" />
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="f-body mb-1 text-xs font-semibold text-muted-foreground">Suggested lodging</legend>
        {lodging.map((row, index) => (
          <div key={row.key} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
            <Input aria-label={`Lodging ${index + 1} name`} placeholder="Name" value={row.name} onChange={e => patchLodging(row.key, { name: e.target.value })} />
            <Input aria-label={`Lodging ${index + 1} link`} placeholder="https://…" value={row.url} onChange={e => patchLodging(row.key, { url: e.target.value })} />
            <Input aria-label={`Lodging ${index + 1} note`} placeholder="Note" value={row.note} onChange={e => patchLodging(row.key, { note: e.target.value })} />
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove lodging ${index + 1}`} onClick={() => setLodging(current => current.filter(r => r.key !== row.key))}>
              <Trash2 />
            </Button>
          </div>
        ))}
        <div>
          <Button type="button" variant="outline" size="xs" onClick={() => setLodging(current => [...current, { key: crypto.randomUUID(), name: '', url: '', note: '' }])}>
            <Plus /> lodging row
          </Button>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <label className="f-body flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={hasLicense} onChange={e => setHasLicense(e.target.checked)} />
          Fishing licence information
        </label>
        {hasLicense && (
          <>
            <label className="f-body flex items-center gap-2 text-sm">
              <input type="checkbox" checked={licRequired} onChange={e => setLicRequired(e.target.checked)} />
              A licence is required
            </label>
            <fieldset className="flex flex-col gap-2">
              <legend className="f-body mb-1 text-xs font-semibold text-muted-foreground">
                Where to buy — one line per link on the page; an empty label reads “how to buy it”
              </legend>
              {licLinks.map((row, index) => (
                <div key={row.key} className="grid grid-cols-[1fr_1.4fr_auto] items-center gap-2">
                  <Input aria-label={`Licence link ${index + 1} label`} placeholder="Label, e.g. Day licence" value={row.label} onChange={e => patchLink(row.key, { label: e.target.value })} />
                  <Input aria-label={`Licence link ${index + 1} URL`} placeholder="https://…" value={row.url} onChange={e => patchLink(row.key, { url: e.target.value })} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove licence link ${index + 1}`} onClick={() => setLicLinks(current => current.filter(r => r.key !== row.key))}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
              {licLinks.length < LICENSE_MAX_LINKS && (
                <div>
                  <Button type="button" variant="outline" size="xs" onClick={() => setLicLinks(current => [...current, { key: crypto.randomUUID(), label: '', url: '' }])}>
                    <Plus /> licence link
                  </Button>
                </div>
              )}
            </fieldset>
            <Field label="Price, in words">
              <Input value={licPrice} onChange={e => setLicPrice(e.target.value)} placeholder="about NZ$40 a day" />
            </Field>
            <Field label="How to buy — one step per line">
              <Textarea value={licSteps} onChange={e => setLicSteps(e.target.value)} />
            </Field>
          </>
        )}
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Tip guidance">
          <Textarea value={tipGuidance} onChange={e => setTipGuidance(e.target.value)} />
        </Field>
        <Field label="Weather policy">
          <Textarea value={weatherPolicy} onChange={e => setWeatherPolicy(e.target.value)} />
        </Field>
      </div>

      <Field label="When the offer arrives" hint="e.g. “48–72 h” or “3–5 working days”">
        <Input value={offerEta} onChange={e => setOfferEta(e.target.value)} />
      </Field>

      <SaveBar label="Save content" pending={pending} state={state} onSave={save} />
    </Section>
  )
}
