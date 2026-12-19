'use client'

/**
 * /admin/hubs/<slug> (FA-7.14, tj D1 2026-12-16): what a hub still keeps in `destination_hubs` — its
 * name on breadcrumbs and links, its season months and its species. The home page tiles, the offer
 * breadcrumbs and the hub's own season bar and hero facts read these. Everything else on a hub (H1,
 * intro, SEO, photo, FAQ, section texts) is its page in /admin/pages.
 */
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Counter, FieldLabel, Hint, RED, TextArea, TextInput } from '../editor-fields'
import { H1_MAX, HubFieldsPayloadSchema, MONTH_NAMES, SPECIES_MAX, type HubFieldsPayload } from '@fa/db/shared/hubs/editor'
import { useCms } from './cms-context'

export type HubFieldsFormValues = { h1: string; seasonMonths: number[]; peakMonths: number[]; species: string[] }

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

function MonthPicker({ legend, selected, enabled, onToggle, testId }: {
  legend: string
  selected: number[]
  /** A month that cannot be picked (a best month outside the season). */
  enabled: (month: number) => boolean
  onToggle: (month: number) => void
  testId: string
}) {
  return (
    <fieldset data-testid={testId}>
      <legend className="block text-xs font-semibold uppercase tracking-[0.16em] mb-2 f-body" style={{ color: 'rgba(10,46,77,0.55)' }}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {MONTHS.map(m => {
          const on = selected.includes(m)
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              aria-label={`${legend}: ${MONTH_NAMES[m - 1]}`}
              disabled={!enabled(m)}
              onClick={() => onToggle(m)}
              className="px-3 py-1.5 rounded-full text-xs font-semibold f-body transition-all disabled:opacity-30 disabled:cursor-not-allowed"
              style={on
                ? { background: '#0A2E4D', color: '#F8FAFB', border: '1.5px solid #0A2E4D' }
                : { background: '#F3EDE4', color: '#0A2E4D', border: '1.5px solid rgba(10,46,77,0.1)' }}
            >
              {MONTH_NAMES[m - 1]}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

export function HubFieldsForm({ slug, initialValues: v }: { slug: string; initialValues: HubFieldsFormValues }) {
  const { actions: { saveHubFields }, links } = useCms()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [h1, setH1] = useState(v.h1)
  const [seasonMonths, setSeasonMonths] = useState(v.seasonMonths)
  const [peakMonths, setPeakMonths] = useState(v.peakMonths)
  const [speciesText, setSpeciesText] = useState(v.species.join('\n'))
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const species = speciesText.split('\n').map(s => s.trim()).filter(s => s !== '')
  const payload = (): HubFieldsPayload => ({ h1, seasonMonths, peakMonths, species })

  // The same schema the server runs; anything it refuses blocks saving.
  const issues: Record<string, string> = {}
  const checked = HubFieldsPayloadSchema.safeParse(payload())
  if (!checked.success) {
    for (const issue of checked.error.issues) {
      const key = issue.path.join('.')
      if (issues[key] == null) issues[key] = issue.message
    }
  }
  const blocked = Object.keys(issues).length > 0

  function toggleSeason(month: number) {
    if (seasonMonths.includes(month)) {
      setSeasonMonths(seasonMonths.filter(m => m !== month))
      // The best months stay inside the season: leaving a month out of it takes it out of those too.
      setPeakMonths(peakMonths.filter(m => m !== month))
    } else {
      setSeasonMonths([...seasonMonths, month].sort((a, b) => a - b))
    }
  }
  function togglePeak(month: number) {
    setPeakMonths(peakMonths.includes(month) ? peakMonths.filter(m => m !== month) : [...peakMonths, month].sort((a, b) => a - b))
  }

  function save() {
    if (isPending || blocked) return
    setError(null)
    setMessage(null)
    startTransition(async () => {
      const result = await saveHubFields(slug, payload())
      if (!result.success) {
        setError(result.error)
        return
      }
      setMessage(result.changed ? 'Saved. The hub, the home page and the offer breadcrumbs show the change within a moment.' : 'Nothing was changed.')
      router.refresh()
    })
  }

  const issueLine = (key: string) => issues[key] != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{issues[key]}</p>

  return (
    <form onSubmit={e => { e.preventDefault(); save() }} className="space-y-8">
      {message != null && (
        <div role="status" className="px-4 py-3 rounded-2xl text-sm f-body" style={{ background: 'rgba(10,46,77,0.06)', color: '#0A2E4D' }}>
          {message}{' '}
          <Link href={`${links.site}/${slug}`} target="_blank" className="underline font-semibold">View the hub →</Link>
        </div>
      )}

      <section className="max-w-2xl">
        <FieldLabel htmlFor="h1" required>Name in breadcrumbs and links</FieldLabel>
        <TextInput id="h1" value={h1} onChange={e => setH1(e.target.value)} invalid={issues.h1 != null} />
        <Counter id="h1-count" value={h1} max={H1_MAX} />
        {issueLine('h1')}
        <Hint>The hub&rsquo;s name in its offers&rsquo; breadcrumbs. Not the H1 on the hub page — that one is the page&rsquo;s, in Pages.</Hint>
      </section>

      <section className="max-w-2xl space-y-5">
        <h2 className="text-sm font-bold f-display" style={{ color: '#0A2E4D' }}>Season</h2>
        <MonthPicker legend="Season" selected={seasonMonths} enabled={() => true} onToggle={toggleSeason} testId="season-months" />
        <MonthPicker legend="Best months" selected={peakMonths} enabled={m => seasonMonths.includes(m)} onToggle={togglePeak} testId="peak-months" />
        {issueLine('peakMonths')}
        <Hint>The hub&rsquo;s season bar and hero facts, and the season on its home page tile. The note under the bar is the page&rsquo;s, in Pages.</Hint>
      </section>

      <section className="max-w-2xl">
        <FieldLabel htmlFor="species">Species</FieldLabel>
        <TextArea id="species" value={speciesText} onChange={e => setSpeciesText(e.target.value)} rows={5} invalid={issues.species != null} placeholder="One species per line" />
        <Hint>{species.length}/{SPECIES_MAX} · Leave empty and the hub lists the species of its own offers. Fill it and this list replaces that one.</Hint>
        {issueLine('species')}
      </section>

      {error != null && (
        <p role="alert" data-testid="form-error" className="text-sm f-body px-4 py-3 rounded-2xl max-w-2xl" style={{ background: 'rgba(179,38,30,0.08)', color: RED }}>
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending || blocked}
        className="px-6 py-3 rounded-2xl text-sm font-semibold f-body transition-all hover:brightness-90 disabled:opacity-40 disabled:cursor-not-allowed"
        style={{ background: '#0A2E4D', color: '#F8FAFB' }}
      >
        {isPending ? 'Saving…' : 'Save changes'}
      </button>
    </form>
  )
}
