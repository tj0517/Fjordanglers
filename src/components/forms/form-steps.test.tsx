// @vitest-environment jsdom
/**
 * Design pass 2, batch 8 — the stepped card's height: the tallest step's (the page does not jump),
 * unless that leaves more than 160 px of empty card under the step on screen — then, once the
 * visitor has moved, the card fits the step.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react'
import { useState } from 'react'
import { FormSteps } from './form-steps'

let sizes: number[] = []
let notify: (() => void) | null = null
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { notify = cb } observe() {} disconnect() {} })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) { const step = this.getAttribute('data-form-step'); return step == null ? 0 : sizes[Number(step) - 1] ?? 0 },
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight'); notify = null })

function Card() {
  const [step, setStep] = useState(0)
  return (
    <FormSteps
      formType="plan_form" current={step} testId="card"
      renderStep={i => <p>step {i + 1}</p>}
      onContinue={() => { setStep(s => Math.min(2, s + 1)); return true }}
      onBack={() => setStep(s => s - 1)}
    />
  )
}

const cell = () => screen.getByTestId('card').querySelector('[data-form-step="1"]')!.parentElement as HTMLElement

describe('the stepped card\'s height', () => {
  it('steps of a like height: the tallest holds on every step — the card does not move', () => {
    sizes = [500, 560, 450]
    render(<Card />)
    act(() => notify?.())
    fireEvent.click(screen.getByTestId('form-steps-continue'))
    fireEvent.click(screen.getByTestId('form-steps-continue'))
    expect(screen.getByTestId('card').getAttribute('data-step')).toBe('3')
    expect(cell().style.height).toBe('')
  })

  it('red: a step 900 px shorter than the tallest — the card fits it; on load only step 1 takes room', () => {
    sizes = [1300, 1675, 700]
    render(<Card />)
    act(() => notify?.())
    // On load: the other steps take no room (the card is step 1's height from the server on).
    expect(cell().style.height).toBe('')
    expect(screen.getByTestId('card').querySelector('[data-form-step="2"]')!.className.split(/\s+/)).toContain('hidden')
    fireEvent.click(screen.getByTestId('form-steps-continue'))      // → 2, the tallest
    expect(cell().style.height).toBe('')
    // Moved: the others are stacked, invisible, so the tallest can hold the height.
    expect(screen.getByTestId('card').querySelector('[data-form-step="1"]')!.className.split(/\s+/)).toContain('invisible')
    fireEvent.click(screen.getByTestId('form-steps-continue'))      // → 3
    expect(cell().style.height).toBe('700px')
    fireEvent.click(screen.getByTestId('form-steps-back'))          // → 2
    expect(cell().style.height).toBe('')
  })
})
