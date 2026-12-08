'use client'

/**
 * "How booking works" cards with a look picked from the address (design pass 5, tj 2026-12-08): the
 * navy-edged cards by default, the cream 3D cards (`.b3d-cream`) with `?hbw=cream` — for comparing
 * the two on one page. Read after hydration; the server draws the default.
 */
import { useSyncExternalStore } from 'react'
import { CardGrid, StepCard } from '@/components/site/cards'

const noSubscribe = () => () => {}

export function stepLookFrom(search: string): 'default' | 'cream' {
  return new URLSearchParams(search).get('hbw') === 'cream' ? 'cream' : 'default'
}

export function StepCardsGrid({ steps, narrow }: {
  steps: readonly { title: string; label: string | null; text: string | null }[]
  narrow: boolean
}) {
  const look = useSyncExternalStore(noSubscribe, () => stepLookFrom(window.location.search), () => 'default' as const)
  return (
    <CardGrid count={steps.length} narrow={narrow} as="ol">
      {steps.map((step, i) => (
        <li key={`${i}-${step.title}`} data-step={i + 1} className="flex flex-col [&>*]:flex-1">
          <StepCard number={i + 1} title={step.title} label={step.label ?? undefined} cream={look === 'cream'}>
            {step.text ?? undefined}
          </StepCard>
        </li>
      ))}
    </CardGrid>
  )
}
