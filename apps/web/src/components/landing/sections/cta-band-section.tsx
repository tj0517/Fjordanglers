/**
 * `cta_band` (FA-7.07, tj decision 5) — "Still not sure which trip fits?": a line, a small text and
 * one button, in the salmon band in the mockup (the section's background draws the band). Nothing is
 * drawn without both a button label and a link: a band without its button has nothing to offer. The
 * link follows the page CTA's rule (a site path, an anchor or an https URL — `optionalLink`).
 */
import { NAVY } from '@/components/site/ui'
import type { CtaBandData } from '@fa/db/shared/landing/section-types'
import { has } from './shared'

export function renderCtaBand(data: CtaBandData) {
  const button = data.items[0]
  if (button == null || !has(button.label) || !has(button.href)) return null
  return {
    node: (
      <div className="flex flex-wrap items-center justify-between gap-4" data-testid="cta-band">
        <span className="flex min-w-0 flex-col gap-1">
          {has(data.heading) && <span className="f-display text-[24px] font-bold leading-tight md:text-[26px]">{data.heading}</span>}
          {has(data.subtitle) && <span className="f-body text-[16px]">{data.subtitle}</span>}
        </span>
        <a
          href={button.href}
          className="f-body inline-flex min-h-[48px] items-center rounded-[10px] px-[22px] text-[15px] font-bold no-underline"
          style={{ background: '#FDFAF7', color: NAVY, border: `1.5px solid ${NAVY}` }}
        >
          {button.label}
        </a>
      </div>
    ),
  }
}
