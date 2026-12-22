'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { packExport } from '@fa/core/archive/pack'
import { ArchiveFormatError } from '@fa/core/archive/types'
import { uploadArchiveFile } from '@fa/db/archive/upload'
import { cancelUpload, finishUpload, startUpload } from '@/actions/archive'
import { CARD, ErrorText } from '@/components/ui/controls'
import { FAILED, REFUSALS, counted } from '@/lib/archive-text'

type Outcome = { ok: boolean; message: string }

export function UploadForm() {
  const router = useRouter()
  const [step, setStep] = useState('')
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [pending, startWork] = useTransition()

  async function send(file: File): Promise<Outcome> {
    setStep('Reading the file…')
    let packed: Blob
    try {
      packed = await packExport(file, share => setStep(`Reading the file… ${Math.floor(share * 100)}%`))
    } catch (error) {
      return { ok: false, message: REFUSALS[error instanceof ArchiveFormatError ? error.code : 'unknown_format'] }
    }
    setStep('Uploading…')
    const place = await startUpload({ fileName: file.name })
    if (place == null) return { ok: false, message: REFUSALS.gone }
    if (!(await uploadArchiveFile(place.path, place.token, packed))) {
      await cancelUpload({ importId: place.importId })
      return { ok: false, message: REFUSALS.gone }
    }
    setStep('Saving the conversations…')
    const result = await finishUpload({ importId: place.importId })
    if (result == null) return { ok: false, message: FAILED }
    if (!result.ok) return { ok: false, message: REFUSALS[result.code] }
    const found = result.channel === 'profile' ? counted(result.conversations, 'guide profile')
      : `${counted(result.messages, 'message')} in ${counted(result.conversations, 'conversation')}`
    const added = result.channel === 'profile' ? counted(result.newMessages, 'new version') : counted(result.newMessages, 'new message')
    return result.failures.length === 0 ? { ok: true, message: `${found}: ${added}.` }
      : { ok: false, message: `${found}: ${added}. Not imported: ${result.failures.join(', ')}.` }
  }

  function choose(file: File | undefined) {
    if (file == null) return
    setOutcome(null)
    startWork(async () => {
      // A lost connection or an expired session throws here.
      const result = await send(file).catch(() => ({ ok: false, message: FAILED }))
      setOutcome(result)
      router.refresh()
    })
  }

  return (
    <section aria-label="Upload" className={`mt-6 p-4 ${CARD}`}>
      <label className="block text-sm f-body font-semibold text-primary">
        Upload a file
        <input
          type="file" disabled={pending} accept=".txt,.zip,.json,.mbox,.eml,.md"
          className="mt-2 block w-full text-sm font-normal f-body text-primary/70 file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-primary file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-white disabled:opacity-60"
          onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }}
        />
      </label>
      <p className="mt-2 text-xs f-body text-foreground/45">
        WhatsApp (.txt or .zip), Instagram and Messenger (.zip or JSON), mailbox (.mbox, or .zip of .eml), iMessage (file from the Mac script), guide profile (.md).
      </p>
      {pending && <p role="status" className="mt-3 text-sm f-body text-primary/70">{step} Keep this page open.</p>}
      {!pending && outcome != null && (outcome.ok
        ? <p role="status" className="mt-3 text-sm f-body text-primary">{outcome.message}</p>
        : <ErrorText>{outcome.message}</ErrorText>)}
    </section>
  )
}
