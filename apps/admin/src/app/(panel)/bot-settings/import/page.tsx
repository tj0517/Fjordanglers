import { z } from 'zod'
import { listPeople } from '@fa/core/archive/import'
import { readIndexView } from '@fa/core/archive/indexing'
import { listImportConversations, listImports, listUnassigned } from '@fa/db/archive/screen'
import { ImportList } from '@/components/archive/import-list'
import { IndexNowButton } from '@/components/archive/index-now-button'
import { IndexFailure, IndexStatus } from '@/components/archive/index-status'
import { UnassignedList } from '@/components/archive/unassigned-list'
import { UploadForm } from '@/components/archive/upload-form'
import { PageBody, PageHeader } from '@/components/ui/page'
import { pickTab, Tabs } from '@/components/ui/tabs'
import { archiveDeps } from '@/lib/core-deps'
import { staffPage } from '@/lib/panel-page'

// Processing an upload is an action of this page; a mailbox takes minutes, not seconds.
export const maxDuration = 300

const PageNumber = z.coerce.number().int().min(1).max(10_000).catch(1)
const AddressSchema = z.object({ page: PageNumber, import: z.uuid().optional().catch(undefined), part: PageNumber })

const TABS = ['upload', 'unmatched', 'imports'] as const

export default staffPage(async ({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) => {
  const search = await searchParams
  const tab = pickTab(search.tab, TABS)
  const address = AddressSchema.parse(search)
  // The count of conversations without a person stands on every tab; the rest is read for the tab that draws it.
  const [unassigned, index, people, imports, open] = await Promise.all([
    listUnassigned(address.page - 1),
    readIndexView(archiveDeps.embedder.model),
    tab === 'upload' ? [] : listPeople(),
    tab === 'imports' ? listImports() : [],
    tab !== 'imports' || address.import == null ? null : listImportConversations(address.import, address.part - 1),
  ])
  // The browser needs what tells two people apart, not their numbers and accounts.
  const choices = people
    .map(p => ({ kind: p.kind, id: p.id, name: p.names[0] ?? '', email: p.kind === 'client' ? p.emails[0] ?? null : null }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <>
      <PageHeader
        crumbs={[['Bot settings', '/bot-settings'], ['Import conversations']]} label="Bot settings" title="Import"
        sub={<IndexStatus view={index} />}
        actions={<IndexNowButton />}
        below={index.lastError != null && index.failedAt != null ? <IndexFailure error={index.lastError} at={index.failedAt} /> : undefined}
        tabs={(
          <Tabs
            path="/bot-settings/import" active={tab}
            items={[
              { key: 'upload', label: 'Upload' },
              { key: 'unmatched', label: 'Without a person', count: unassigned.total },
              { key: 'imports', label: 'Imports' },
            ]}
          />
        )}
      />
      <PageBody>
        {tab === 'upload' && <UploadForm />}
        {tab === 'unmatched' && <UnassignedList rows={unassigned.rows} total={unassigned.total} page={address.page} people={choices} />}
        {tab === 'imports' && <ImportList imports={imports} open={address.import != null && open != null ? { id: address.import, page: address.part, ...open } : null} people={choices} />}
      </PageBody>
    </>
  )
})
