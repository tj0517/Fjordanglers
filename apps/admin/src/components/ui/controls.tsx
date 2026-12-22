import type { ComponentProps } from 'react'

/** Every field of the panel. 16 px on a phone, so that iOS does not zoom in on focus. */
export const INPUT = 'w-full min-h-11 rounded-control border border-control bg-surface px-2.5 py-1.5 text-base text-primary outline-none transition-colors placeholder:text-muted focus:border-primary disabled:opacity-60 lg:min-h-[34px] lg:text-[13.5px]'
export const CARD = 'rounded-card border border-line bg-surface'
export const SMALL_LABEL = 'mb-1.5 block text-[12.5px] font-medium text-subtle'
/** The small upper-case line above a title or a group. */
export const EYEBROW = 'text-[11px] font-semibold uppercase tracking-[0.08em] text-muted'
export const SECTION_TITLE = 'text-[15px] font-semibold leading-[1.4] text-primary'

const TONES = {
  /** The one main button of a screen: salmon, with navy text (white on salmon is too weak to read). */
  accent:  'border-accent bg-accent font-semibold text-primary',
  primary: 'border-primary bg-primary text-surface',
  plain:   'border-control bg-surface text-primary hover:border-control-strong',
  pressed: 'border-control-strong bg-selected text-primary',
  danger:  'border-danger-line bg-surface text-danger hover:border-danger',
}
const SIZES = {
  md: 'h-11 px-3.5 text-[13px] lg:h-[34px]',
  sm: 'h-9 px-2.5 text-[12.5px] lg:h-7',
}

export type ButtonTone = keyof typeof TONES

/** The look of `Button`, for a link that stands in for one. */
export const buttonClass = (tone: ButtonTone = 'plain', size: keyof typeof SIZES = 'md') =>
  `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control border font-medium cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-progress ${SIZES[size]} ${TONES[tone]}`

export function Button({ tone = 'plain', size = 'md', ...props }: ComponentProps<'button'> & { tone?: ButtonTone; size?: keyof typeof SIZES }) {
  return <button type="button" {...props} className={buttonClass(tone, size)} />
}

export function ErrorText({ children }: { children: string | null }) {
  if (children == null) return null
  return <p role="alert" className="mt-2 text-[12.5px] text-danger">{children}</p>
}
