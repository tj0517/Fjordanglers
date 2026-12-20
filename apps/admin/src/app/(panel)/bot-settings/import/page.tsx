import Link from 'next/link'
import { z } from 'zod'
import { listPeople } from '@fa/core/archive/import'
import { readIndexView } from '@fa/core/archive/indexing'
import { listImportConversations, listImports, listUnassigned } from '@fa/db/archive/screen'
import { ImportList } from '@/components/archive/import-list'
import { IndexStatus } from '@/components/archive/index-status'
import { UnassignedList } from '@/components/archive/unassigned-list'
import { UploadForm } from '@/components/archive/upload-form'
import { archiveDeps } from '@/lib/core-deps'
import { staffPage } from '@/lib/panel-page'

// Processing an upload is an action of this page; a mailbox takes minutes, not seconds.
export const maxDuration = 300

const PageNumber = z.coerce.number().int().min(1).max(10_000).catch(1)
const AddressSchema = z.object({ page: PageNumber, import: z.uuid().optional().catch(undefined), part: PageNumber })

export default staffPage(async ({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) => {
  const address = AddressSchema.parse(await searchParams)
  const [imports, unassigned, people, open, index] = await Promise.all([
    listImports(), listUnassigned(address.page - 1), listPeople(),
    address.import == null ? null : listImportConversations(address.import, address.part - 1),
    readIndexView(archiveDeps.embedder.model),
  ])
  // The browser needs what tells two people apart, not their numbers and accounts.
  const choices = people
    .map(p => ({ kind: p.kind, id: p.id, name: p.names[0] ?? '', email: p.kind === 'client' ? p.emails[0] ?? null : null }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="px-4 py-6 lg:px-8 lg:py-8">
      <Link href="/bot-settings" className="text-sm f-body text-foreground/45 hover:text-foreground">← Bot settings</Link>
      <h1 className="mt-2 text-foreground text-3xl font-bold f-display">Import</h1>
      <IndexStatus view={index} withButton className="mt-4" />
      <UploadForm />
      <UnassignedList rows={unassigned.rows} total={unassigned.total} page={address.page} people={choices} />
      <ImportList imports={imports} open={address.import != null && open != null ? { id: address.import, page: address.part, ...open } : null} people={choices} />
    </div>
  )
})
