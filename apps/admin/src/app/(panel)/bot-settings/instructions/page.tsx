import { staffPage } from '@/lib/panel-page'
import { loadBotInstruction } from '@/actions/bot-instructions'
import { InstructionsEditor } from '@/components/bot-instructions/instructions-editor'
import { publicSiteUrl } from '@/lib/cms/public-site'
import { pickTab } from '@/components/ui/tabs'

// B13: read ?tab= (consistent with the Tabs component and pickTab()) instead of ?kind=
type Props = { searchParams: Promise<{ tab?: string }> }

export default staffPage(async ({ searchParams }: Props) => {
  const rawTab = (await searchParams).tab
  const kind = pickTab(rawTab, ['instructions', 'tone'] as const)

  const result = await loadBotInstruction({ kind })

  const entry             = result.ok ? result.entry : null
  const initialNoEntry    = !result.ok && result.noEntry === true
  const initialLoadError  = !result.ok && !result.noEntry ? result.message : null

  return (
    <InstructionsEditor
      kind={kind}
      initialEntry={entry}
      initialNoEntry={initialNoEntry}
      initialLoadError={initialLoadError}
      oldPanelUrl={publicSiteUrl()}
    />
  )
})
