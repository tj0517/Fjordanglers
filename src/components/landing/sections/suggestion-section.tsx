/**
 * `suggestion` (FA-7.07) — "Not sure which trip?": the heading block, the "Get my suggestion" button
 * with its note, three benefits with icons, and the short form the button opens (./suggestion-form.tsx).
 * Grain in the mockup (the section's background). Every word is the panel's; the icons are picked
 * from a list, their SVGs (the mockup's) are layout and live here.
 */
import type { ReactNode } from 'react'
import { ON_DARK, SALMON_ON_DARK } from '@/components/site/ui'
import { getHubCountries, getHubForSlug } from '@/lib/destinations'
import type { SuggestionData } from '@/lib/landing/section-types'
import { SuggestionBlock } from './suggestion-form'
import { SectionHead, has, type SectionContext } from './shared'

const svg = (children: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={SALMON_ON_DARK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

const ICONS: Record<SuggestionData['items'][number]['benefits'][number]['icon'], ReactNode> = {
  clock: svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  list: svg(<path d="M4 7h16M4 12h16M4 17h10" />),
  check: svg(<path d="m5 12.5 4.5 4.5L19 7.5" />),
}

/** The page hub's one country (for the lead value estimate), or null for a hub of several. */
function hubCountry(pageSlug: string): string | null {
  const hub = getHubForSlug(pageSlug.split('/')[0] ?? '')
  const countries = hub == null ? [] : getHubCountries(hub)
  return countries.length === 1 ? countries[0]! : null
}

export function renderSuggestion(data: SuggestionData, ctx: SectionContext) {
  const content = data.items[0]
  if (content == null) return null
  const textColor = ctx.dark ? ON_DARK : undefined

  const benefits = content.benefits.length === 0 ? null : (
    <ul className="m-0 flex min-w-0 flex-[1_1_300px] list-none flex-col gap-5 p-0" data-testid="suggestion-benefits">
      {content.benefits.map((b, i) => (
        <li key={i} className="flex items-start gap-3.5">
          <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(255,255,255,.12)' }}>{ICONS[b.icon]}</span>
          <span className="f-body flex flex-col gap-1">
            <span className="text-[16.5px] font-bold" style={{ color: ctx.dark ? '#FFFFFF' : undefined }}>{b.title}</span>
            {has(b.text) && <span className="text-[15px]" style={{ lineHeight: 1.5, color: textColor }}>{b.text}</span>}
          </span>
        </li>
      ))}
    </ul>
  )

  return {
    node: (
      <SuggestionBlock
        head={<SectionHead eyebrow={data.eyebrow} heading={data.heading} subtitle={data.subtitle} dark={ctx.dark} />}
        benefits={benefits}
        buttonLabel={content.button_label}
        buttonNote={has(content.button_note) ? content.button_note : null}
        pageSlug={ctx.pageSlug}
        country={hubCountry(ctx.pageSlug)}
        note={has(data.body) ? data.body : null}
      />
    ),
  }
}
