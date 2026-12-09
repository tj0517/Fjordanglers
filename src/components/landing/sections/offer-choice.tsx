'use client'

/**
 * The option an inquiry from a page built from sections is filed under (FA-7.04, O-56 c; design
 * pass 2, tj 2026-12-09: an option's offer is optional — with one the inquiry is pinned to it,
 * without one it goes in with no offer and the option's label).
 *
 * One provider per page holds the visitor's choice, so a trip card's "Check dates" can pick an
 * offer for the form further down (D1: nothing is picked until the visitor picks). The form is the
 * v2 inquiry form, unchanged (D4): `InquiryWizardProvider` over `InquiryInline`, filed against the
 * picked offer through the one inquiry path (`/api/inquiries` → `createInquiry` → `inquiry.created`).
 * Until an offer is picked the form does not move on: its `guard` asks for the choice instead.
 *
 * The browser only ever holds ids and what the form needs; the server checks the id again on
 * submit (the API refuses an offer that does not exist or is not active, and an inquiry with no
 * offer from a page that is hidden or has no visible inquiry form).
 *
 * Design pass (tj 2026-12-08): the form's provider wraps the whole page, as on the v2 offer page,
 * so the sidebar's "Check availability", the phone's bottom bar and a trip card's button open the
 * same full-screen form the v2 page opens — with their trip picked — instead of scrolling down to
 * the form. A page with no visible inquiry form has no provider form: they stay anchors.
 */

import { createContext, useCallback, useContext, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { InquiryInline, InquiryWizardProvider, useInquiryWizardOptional, type InquiryWizardPage } from '@/components/inquiry-wizard/inquiry-wizard'
import { CREAM, NAVY, ON_DARK, SALMON_CTA, buttonClass, primaryButtonStyle, SALMON } from '@/components/site/ui'
import { INQUIRY_ANCHOR } from './shared'

/** One option in the form: its label from the panel, its offer if any, and the form's view of it. */
export type OfferChoice = {
  /** The option's identity in the form (its place in the panel's list) — the offer is optional. */
  key: string
  offerId: string | null
  label: string
  guideFirstName: string | null
  wizard: InquiryWizardPage
}

type ChoiceValue = {
  choices: readonly OfferChoice[]
  chosen: OfferChoice | null
  choose: (key: string) => boolean
  missing: boolean
  requireChoice: () => boolean
  groupRef: React.RefObject<HTMLDivElement | null>
  /** What the form runs on before a choice (D1): the first option's rules, no trip named; the page's own with no options. */
  unpicked: InquiryWizardPage
}

/** The page's inquiry form: its options and what it runs on with none. Null = the page has no visible form. */
export type PageInquiryForm = { choices: readonly OfferChoice[]; base: InquiryWizardPage }

const Ctx = createContext<ChoiceValue | null>(null)

const NO_CHOICES: readonly OfferChoice[] = []

export function OfferChoiceProvider({ form, children }: { form: PageInquiryForm | null; children: ReactNode }) {
  const choices = form?.choices ?? NO_CHOICES
  const base = form?.base ?? null
  const [chosenKey, setChosenKey] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const groupRef = useRef<HTMLDivElement | null>(null)

  const chosen = choices.find(c => c.key === chosenKey) ?? null

  const choose = useCallback((key: string) => {
    if (!choices.some(c => c.key === key)) return false
    setChosenKey(key)
    setMissing(false)
    return true
  }, [choices])

  // The form's guard: true when an option is picked or there is none to pick; otherwise shows the
  // message and takes the visitor to the choice.
  const requireChoice = useCallback(() => {
    if (chosen != null || choices.length === 0) return true
    setMissing(true)
    groupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    groupRef.current?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus({ preventScroll: true })
    return false
  }, [chosen, choices.length])

  // Memoised: the form recomputes its rules when its page object changes.
  const unpicked = useMemo(() => {
    const first = choices[0]
    if (first != null) return { ...first.wizard, experienceName: 'Pick a trip above', selectedOption: null }
    return base
  }, [choices, base])

  const value = useMemo(
    () => (unpicked == null ? null : { choices, chosen, choose, missing, requireChoice, groupRef, unpicked }),
    [choices, chosen, choose, missing, requireChoice, unpicked],
  )
  // One form for the page: the inline step 1 in the inquiry section and the full-screen wizard every
  // CTA opens share its answers. No visible inquiry form → no form anywhere on the page.
  if (value == null) return <>{children}</>
  return (
    <Ctx.Provider value={value}>
      <InquiryWizardProvider page={chosen?.wizard ?? value.unpicked} guard={requireChoice}>
        {children}
      </InquiryWizardProvider>
    </Ctx.Provider>
  )
}

/**
 * Opens the page's full-screen form with an option picked: the one whose offer is `offerId` when
 * there is one, else the one already picked, else the first (the page's main trip); with no options,
 * just the form. False when there is no form to open — the caller's link then does what links do.
 */
function useOpenForm(): (offerId?: string) => boolean {
  const ctx = useContext(Ctx)
  const wizard = useInquiryWizardOptional()
  return useCallback((offerId?: string) => {
    if (ctx == null || wizard == null) return false
    if (ctx.choices.length > 0) {
      const target = (offerId != null ? ctx.choices.find(c => c.offerId === offerId)?.key : undefined)
        ?? ctx.chosen?.key
        ?? ctx.choices[0]?.key
      if (target == null || !ctx.choose(target)) return false
    }
    wizard.openAt(1)
    return true
  }, [ctx, wizard])
}

/**
 * A trip card's button (D1): picks the card's offer and opens the form with it. When the card's
 * offer is not one of the form's choices it only goes to the form.
 */
export function ChooseOfferButton({ offerId, children }: { offerId: string; children: ReactNode }) {
  const ctx = useContext(Ctx)
  const openForm = useOpenForm()
  return (
    <a
      href={`#${INQUIRY_ANCHOR}`}
      onClick={(event: MouseEvent) => {
        if (ctx?.choices.some(c => c.offerId === offerId) === true && openForm(offerId)) event.preventDefault()
      }}
      className={`${buttonClass.primary} inline-flex min-h-[44px] flex-none items-center px-5 text-[14.5px] font-bold`}
      style={{ borderRadius: 10, color: '#FFFFFF', background: SALMON_CTA, textDecoration: 'none' }}
    >
      {children}
    </a>
  )
}

/** The choice (radio cards, when the panel lists options) over the v2 inquiry form. Drawn on the grain block of `inquiry_form`. */
export function OfferChoiceForm() {
  const ctx = useContext(Ctx)
  if (ctx == null) return null
  const { choices, chosen, choose, missing, groupRef } = ctx

  return (
    <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-5">
      {choices.length > 0 && <div
        ref={groupRef}
        role="radiogroup"
        aria-labelledby="offer-choice-label"
        aria-describedby={missing ? 'offer-choice-error' : undefined}
        aria-invalid={missing || undefined}
        className="flex flex-col gap-3"
      >
        <p id="offer-choice-label" className="f-body m-0 text-[15px] font-bold" style={{ color: '#FFFFFF' }}>Pick your trip</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {choices.map(c => {
            const on = chosen?.key === c.key
            return (
              <label
                key={c.key}
                className={`f-body flex cursor-pointer items-start gap-3 rounded-[14px] ${on ? 'b3d-cr' : ''}`}
                style={{
                  padding: '14px 16px', minHeight: 44,
                  background: on ? SALMON_CTA : 'rgba(255,255,255,.13)',
                  border: on ? undefined : '1px solid rgba(255,255,255,.28)',
                  color: on ? CREAM : '#FFFFFF',
                }}
              >
                <input
                  type="radio"
                  name="offer-choice"
                  value={c.key}
                  checked={on}
                  onChange={() => choose(c.key)}
                  className="mt-1 h-4 w-4 flex-none"
                  style={{ accentColor: NAVY }}
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[16px] font-bold">{c.label}</span>
                  {c.guideFirstName != null && (
                    <span className="text-[14px]" style={{ color: on ? CREAM : ON_DARK }}>{c.guideFirstName}’s offer</span>
                  )}
                </span>
              </label>
            )
          })}
        </div>
        {missing && (
          <p id="offer-choice-error" role="alert" className="f-body m-0 text-[14.5px] font-semibold" style={{ color: SALMON }}>
            Pick the trip your inquiry is for.
          </p>
        )}
      </div>}

      {/* The v2 form inherits its text colour (on the offer page it sits on cream); here it sits on
          the grain block, whose white would make its headings white on its own cream card. */}
      <div style={{ color: NAVY }}>
        {/* The provider is the page's (OfferChoiceProvider): this is its inline step 1. */}
        <InquiryInline cream3d />
      </div>

      <p className="f-body m-0 text-[14px]" style={{ color: ON_DARK }}>Free inquiry · Deposit once confirmed by your guide</p>
    </div>
  )
}

/**
 * The sidebar / bottom-bar button (no availability is shown or checked, PAGES.md rule 2): opens the
 * page's form full-screen with the picked trip — the first one when none is picked yet — as the v2
 * offer page's widget does. A page whose CTA points elsewhere, or with no form, keeps the plain link.
 */
export function FormLink({ href, children }: { href: string; children: ReactNode }) {
  const openForm = useOpenForm()
  return (
    <a
      href={href}
      onClick={(event: MouseEvent) => { if (href === `#${INQUIRY_ANCHOR}` && openForm()) event.preventDefault() }}
      className={`${buttonClass.primary} w-full`}
      style={{ ...primaryButtonStyle, minHeight: 52, fontSize: 16.5, width: '100%' }}
    >
      {children}
    </a>
  )
}
