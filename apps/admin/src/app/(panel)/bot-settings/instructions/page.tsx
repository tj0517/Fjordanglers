import { staffPage } from '@/lib/panel-page'
import { loadBotInstruction } from '@/actions/bot-instructions'
import { InstructionsEditor } from '@/components/bot-instructions/instructions-editor'
import { publicSiteUrl } from '@/lib/cms/public-site'

type Props = { searchParams: Promise<{ kind?: string }> }

export default staffPage(async ({ searchParams }: Props) => {
  const rawKind = (await searchParams).kind
  const kind: 'instructions' | 'tone' = rawKind === 'tone' ? 'tone' : 'instructions'

  const result = await loadBotInstruction({ kind })

  const entry   = result.ok ? result.entry : null
  const noEntry = !result.ok && 'noEntry' in result && result.noEntry === true

  return (
    <InstructionsEditor
      kind={kind}
      initialEntry={entry}
      noEntry={noEntry}
      oldPanelUrl={publicSiteUrl()}
    />
  )
})
