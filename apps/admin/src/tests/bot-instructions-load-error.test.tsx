/**
 * InstructionsEditor (FA-A.18): load error state — component and page levels.
 *
 * Test 1: component — passes initialLoadError directly to InstructionsEditor.
 * Test 2: page — mocks loadBotInstruction, renders page.tsx, checks that
 *         page.tsx turns { ok: false, noEntry: false, message } into initialLoadError.
 *
 * Rendered as static HTML (renderToStaticMarkup) — no DOM, no effects.
 */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', async original => ({
  ...await original<typeof import('next/navigation')>(),
  useRouter:       () => ({ replace: vi.fn() }),
  usePathname:     () => '/bot-settings/instructions',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/panel-page', () => ({ staffPage: <T,>(page: T) => page }))
vi.mock('@/lib/cms/public-site', () => ({ publicSiteUrl: () => 'https://fjordanglers.com' }))

vi.mock('@/actions/bot-instructions', () => ({
  listBotTryInquiries:   vi.fn(),
  listBotHistory:        vi.fn(),
  saveBotInstruction:    vi.fn(),
  tryBotInstruction:     vi.fn(),
  restoreBotInstruction: vi.fn(),
  loadBotInstruction:    vi.fn(),
}))

import { loadBotInstruction } from '@/actions/bot-instructions'
import { InstructionsEditor } from '@/components/bot-instructions/instructions-editor'
import BotSettingsInstructionsPage from '@/app/(panel)/bot-settings/instructions/page'

const page = BotSettingsInstructionsPage as unknown as (props: object) => Promise<React.ReactElement>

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

describe('BotSettingsInstructionsPage — load error from page.tsx', () => {
  it('passes the message from loadBotInstruction to InstructionsEditor', async () => {
    vi.mocked(loadBotInstruction).mockResolvedValue({
      ok: false, noEntry: false, message: 'Could not load the entry. Please try again.',
    })
    const html = renderToStaticMarkup(
      await page({ searchParams: Promise.resolve({}) }),
    )
    expect(html).toContain('Could not load the entry. Please try again.')
    expect(html).toContain('Retry')
    expect(html).not.toContain('no single active')
  })
})
