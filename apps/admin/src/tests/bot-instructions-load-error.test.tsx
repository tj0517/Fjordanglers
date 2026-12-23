/**
 * InstructionsEditor (FA-A.18): load error state.
 *
 * When loadBotInstruction returns { ok: false, noEntry: false }, page.tsx passes
 * initialLoadError to InstructionsEditor.  This test verifies that the component
 * renders the error panel and Retry, not the no-entry message.
 *
 * Rendered as static HTML (renderToStaticMarkup) — no DOM, no effects.
 */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', async original => ({
  ...await original<typeof import('next/navigation')>(),
  useRouter:      () => ({ replace: vi.fn() }),
  usePathname:    () => '/bot-settings/instructions',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/actions/bot-instructions', () => ({
  listBotTryInquiries:   vi.fn(),
  listBotHistory:        vi.fn(),
  saveBotInstruction:    vi.fn(),
  tryBotInstruction:     vi.fn(),
  restoreBotInstruction: vi.fn(),
  loadBotInstruction:    vi.fn(),
}))

import { InstructionsEditor } from '@/components/bot-instructions/instructions-editor'

describe('InstructionsEditor — initialLoadError', () => {
  it('shows the error text and Retry; not the no-entry message', () => {
    const html = renderToStaticMarkup(
      <InstructionsEditor
        kind="instructions"
        initialEntry={null}
        initialNoEntry={false}
        initialLoadError="Could not load the entry. Please try again."
        oldPanelUrl="https://fjordanglers.com"
      />
    )
    expect(html).toContain('Could not load the entry. Please try again.')
    expect(html).toContain('Retry')
    expect(html).not.toContain('no single active')
  })
})
