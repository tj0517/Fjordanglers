import type { ComponentProps } from 'react'
import type { SourceView } from '@/lib/guide-view'

export const INPUT = 'w-full rounded-xl border px-3 py-2 text-sm f-body text-primary outline-none transition-colors bg-primary/4 border-primary/12 focus:border-accent/55 disabled:opacity-60'
export const CARD = 'rounded-2xl border border-primary/8 bg-white'
export const SMALL_LABEL = 'block mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] f-body text-primary/40'

const TONES = {
  primary: 'bg-primary text-white border-primary',
  plain:   'bg-primary/4 text-primary/70 border-primary/10 hover:text-primary',
}

/** The look of `Button`, for a link that stands in for one. */
export const buttonClass = (tone: keyof typeof TONES = 'plain') =>
  `rounded-full border px-3.5 py-1.5 text-xs font-semibold f-body cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-progress ${TONES[tone]}`

export function Button({ tone = 'plain', ...props }: ComponentProps<'button'> & { tone?: keyof typeof TONES }) {
  return <button type="button" {...props} className={buttonClass(tone)} />
}

export function ErrorText({ children }: { children: string | null }) {
  if (children == null) return null
  return <p role="alert" className="mt-2 text-xs f-body text-[rgba(220,50,50,0.9)]">{children}</p>
}

export function Source({ source }: { source: SourceView }) {
  return (
    <p className="text-xs f-body text-foreground/45 break-words">
      {source.text}{source.quote != null && <> · <q>{source.quote}</q></>}
    </p>
  )
}
