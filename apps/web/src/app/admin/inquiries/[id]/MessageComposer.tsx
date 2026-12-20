'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Check, MessageSquare, Mail, Sparkles, Paperclip, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { sendMessageFromThread, proposeDraft, requestAttachmentUpload, removeAttachment } from '@/actions/messages'
import { uploadMessageAttachment } from '@fa/db/message-attachments-upload'
import {
  ATTACHMENTS_MAX_FILES, ATTACHMENTS_TOTAL_MAX_BYTES, ATTACHMENT_TOO_LARGE_TEXT, ATTACHMENT_TYPES_TEXT, attachmentExt, fileSizeText,
} from '@fa/db/shared/message-attachments'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Channel = 'email' | 'whatsapp' | 'instagram'

interface AttachedFile { path: string; name: string; size: number }

function isWaWindowOpen(waLastInboundAt: string | null): boolean {
  if (!waLastInboundAt) return false
  return Date.now() - new Date(waLastInboundAt).getTime() < 24 * 60 * 60 * 1000
}

export function MessageComposer({
  inquiryId,
  guideAssigned    = false,
  anglerHasPhone   = false,
  guideHasPhone    = false,
  waLastInboundAt  = null,
  igEnabled        = false,
  initialDraftId   = null,
  initialDraftText = null,
  aiEnabled,
  anglerFirstName,
  guideFirstName   = null,
  threadSubject    = null,
}: {
  inquiryId:        string
  /** Server-computed: ANTHROPIC_API_KEY is set. Never derived from client-side env (FA-1.32). */
  aiEnabled:        boolean
  /** Used in the neutral placeholder "Write your message to <first name>…" */
  anglerFirstName:  string
  guideFirstName?:  string | null
  guideAssigned?:   boolean
  anglerHasPhone?:  boolean
  guideHasPhone?:   boolean
  /** ISO timestamp of last inbound WA message on this inquiry — determines 24-h window. */
  waLastInboundAt?: string | null
  igEnabled?:       boolean
  /** WA character limit for display (160 for template, 4096 for freeform). */
  _waCharLimit?:    number
  /** Draft row id from the latest agent-drafted message — pre-fills the composer. */
  initialDraftId?:   string | null
  /** Draft body text pre-filled into the composer after deposit link creation. */
  initialDraftText?: string | null
  /** The subject of the running mail thread with the client; null before the first mail. */
  threadSubject?:    string | null
}) {
  const router = useRouter()

  const [channel,       setChannel]       = useState<Channel>('email')
  const [counterpart,   setCounterpart]   = useState<'angler' | 'guide'>('angler')
  const [subject,       setSubject]       = useState('')
  const [body,          setBody]          = useState(initialDraftText ?? '')
  const [isPending,     startTransition]  = useTransition()
  const [error,         setError]         = useState<string | null>(null)
  const [sent,          setSent]          = useState(false)
  const [draftPending,  startDraft]       = useTransition()
  const [draftError,    setDraftError]    = useState<string | null>(null)
  const [draftId,       setDraftId]       = useState<string | null>(initialDraftId ?? null)
  const [newThread,     setNewThread]     = useState(false)
  const [files,         setFiles]         = useState<AttachedFile[]>([])
  const [uploading,     setUploading]     = useState(false)
  const [fileError,     setFileError]     = useState<string | null>(null)
  const [dragging,      setDragging]      = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  // Mails to the client stay in one thread: the subject is the thread's unless it is unlocked.
  const toClientByEmail = channel === 'email' && counterpart === 'angler'
  const subjectLocked   = toClientByEmail && threadSubject != null && !newThread
  const startsNewThread = toClientByEmail && threadSubject != null && newThread

  /** Uploads straight to storage, one file after another; a refusal says why and adds nothing. */
  async function attach(picked: File[]) {
    if (picked.length === 0 || uploading) return
    setFileError(null)
    setUploading(true)
    let current = files
    try {
      for (const file of picked) {
        if (attachmentExt(file.name) == null) { setFileError(`"${file.name}" cannot be attached. Use ${ATTACHMENT_TYPES_TEXT}.`); break }
        if (file.size === 0) { setFileError(`"${file.name}" is empty.`); break }
        if (current.length >= ATTACHMENTS_MAX_FILES) { setFileError(`A message can carry at most ${ATTACHMENTS_MAX_FILES} files.`); break }
        const already = current.reduce((sum, f) => sum + f.size, 0)
        if (already + file.size > ATTACHMENTS_TOTAL_MAX_BYTES) { setFileError(ATTACHMENT_TOO_LARGE_TEXT); break }

        const issued = await requestAttachmentUpload(inquiryId, { fileName: file.name, size: file.size, alreadyAttachedBytes: already })
        if (!issued.success) { setFileError(issued.error); break }
        const uploaded = await uploadMessageAttachment(issued.path, issued.token, file, issued.contentType)
        if (uploaded.error != null) { setFileError(uploaded.error); break }
        current = [...current, { path: issued.path, name: issued.name, size: file.size }]
        setFiles(current)
      }
    } catch {
      setFileError('The file could not be uploaded. Try again.')
    } finally {
      setUploading(false)
      if (fileInput.current != null) fileInput.current.value = ''
    }
  }

  function detach(path: string) {
    setFiles(prev => prev.filter(f => f.path !== path))
    setFileError(null)
    void removeAttachment(inquiryId, path)
  }

  const waOpen = isWaWindowOpen(waLastInboundAt ?? null)

  // WA only available if the chosen counterpart has a phone
  const waAvailable = channel === 'whatsapp'
    ? (counterpart === 'angler' ? anglerHasPhone : guideHasPhone)
    : true

  function handlePropose() {
    setDraftError(null)
    startDraft(async () => {
      const res = await proposeDraft(inquiryId, counterpart, channel)
      if (res.success) {
        setBody(res.text)
        setDraftId(res.draftId)
        if (res.subject != null) setSubject(res.subject)
        router.refresh()
      } else {
        setDraftError(res.error)
      }
    })
  }

  function handleSend() {
    setError(null)
    startTransition(async () => {
      const res = await sendMessageFromThread(inquiryId, {
        channel,
        counterpart,
        subject: subjectLocked ? undefined : subject.trim() || undefined,
        body:    body.trim(),
        draftId: draftId ?? undefined,
        startNewThread:  startsNewThread,
        attachmentPaths: files.map(f => f.path),
      })
      if (res.success) {
        setSubject('')
        setBody('')
        setDraftId(null)
        setNewThread(false)
        setFiles([])
        setSent(true)
        setTimeout(() => setSent(false), 4000)
        router.refresh()
      } else {
        setError(res.error)
      }
    })
  }

  if (sent) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200">
        <Check size={14} className="text-emerald-700 flex-shrink-0" />
        <p className="text-sm font-semibold f-body text-emerald-700">
          Message sent to {counterpart}
        </p>
      </div>
    )
  }

  const isTemplatePath = channel === 'whatsapp' && !waOpen
  const filesMisplaced = files.length > 0 && !toClientByEmail
  const canSend = !uploading && !filesMisplaced && !(startsNewThread && subject.trim() === '') && (channel === 'instagram'
    ? igEnabled
    : isTemplatePath
      ? waAvailable
      : body.trim() !== '')

  const CHANNELS: { id: Channel; label: string; icon: React.ReactNode; disabled?: boolean; reason?: string }[] = [
    { id: 'email',     label: 'Email',     icon: <Mail size={12} /> },
    { id: 'whatsapp',  label: 'WhatsApp',  icon: <MessageSquare size={12} />,
      disabled: counterpart === 'angler' ? !anglerHasPhone : !guideHasPhone,
      reason: 'No phone number on record' },
    { id: 'instagram', label: 'Instagram', icon: <span className="text-[11px] font-bold">IG</span>,
      disabled: !igEnabled, reason: 'Instagram not configured' },
  ]

  return (
    <div
      className={cn('space-y-3', dragging && toClientByEmail && 'rounded-xl ring-2 ring-accent/40')}
      onDragOver={e => { if (toClientByEmail && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={e => {
        if (!toClientByEmail || !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(false)
        void attach(Array.from(e.dataTransfer.files))
      }}
    >
      {/* Channel selector */}
      <div className="flex gap-1.5">
        {CHANNELS.map(ch => (
          <Button
            key={ch.id}
            type="button"
            disabled={ch.disabled}
            title={ch.disabled ? ch.reason : undefined}
            onClick={() => { if (!ch.disabled) { setChannel(ch.id); setDraftId(null) } }}
            className={cn(
              'flex-1 flex items-center justify-center gap-1.5 py-1.5 h-auto rounded-lg text-xs font-semibold f-body border',
              channel === ch.id
                ? 'bg-accent text-white border-transparent'
                : ch.disabled
                  ? 'bg-muted text-muted-foreground/40 border-border cursor-not-allowed'
                  : 'bg-muted text-muted-foreground border-border cursor-pointer',
            )}
          >
            {ch.icon}
            {ch.label}
          </Button>
        ))}
      </div>

      {/* Counterpart selector */}
      {guideAssigned && (
        <div className="flex gap-1.5">
          {(['angler', 'guide'] as const).map(cp => (
            <Button
              key={cp}
              type="button"
              onClick={() => { setCounterpart(cp); setDraftId(null) }}
              className={cn(
                'flex-1 h-auto py-1.5 rounded-lg text-xs font-semibold f-body capitalize border',
                counterpart === cp
                  ? 'bg-primary text-white border-transparent'
                  : 'bg-muted text-muted-foreground border-border',
              )}
            >
              {cp}
            </Button>
          ))}
        </div>
      )}

      {/* WhatsApp window-closed notice */}
      {channel === 'whatsapp' && !waAvailable && (
        <p className="text-xs f-body text-destructive">
          No phone number on record for this {counterpart}.
        </p>
      )}
      {channel === 'whatsapp' && waAvailable && isTemplatePath && (
        <div className="px-3 py-2.5 rounded-xl text-xs f-body bg-amber-50 border border-amber-200 text-amber-700">
          24-hour window closed. Sending a pre-approved template.
        </div>
      )}

      {/* Instagram disabled notice */}
      {channel === 'instagram' && !igEnabled && (
        <p className="text-xs f-body text-muted-foreground">
          Instagram channel inactive — set INSTAGRAM_ACCESS_TOKEN to enable.
        </p>
      )}

      {/* Email subject (email only) */}
      {channel === 'email' && (
        <div>
          <label className="text-[10px] font-bold uppercase tracking-[0.14em] f-body mb-1.5 block text-muted-foreground">
            Subject
          </label>
          {subjectLocked ? (
            <>
              <Input type="text" value={`Re: ${threadSubject}`} readOnly disabled aria-label="Subject (locked to the thread)" />
              <div className="flex items-center justify-between gap-2 mt-1">
                <p className="text-[11px] f-body text-muted-foreground">Stays in the client&rsquo;s mail thread.</p>
                <Button type="button" variant="ghost" size="xs" onClick={() => { setNewThread(true); setSubject('') }} className="text-muted-foreground">
                  Change subject
                </Button>
              </div>
            </>
          ) : (
            <>
              <Input
                type="text"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder={startsNewThread ? 'New subject…' : 'Re: your inquiry…'}
              />
              {startsNewThread && (
                <div className="flex items-center justify-between gap-2 mt-1">
                  <p className="text-[11px] f-body text-amber-700">A new subject starts a new mail thread at the client.</p>
                  <Button type="button" variant="ghost" size="xs" onClick={() => { setNewThread(false); setSubject('') }} className="text-muted-foreground">
                    Keep the thread
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Propose draft — only when AI is available (server flag) */}
      {aiEnabled && !isTemplatePath && (
        <div>
          <Button
            type="button"
            onClick={handlePropose}
            disabled={draftPending}
            className="w-full flex items-center justify-center gap-1.5 h-auto py-2 rounded-xl text-xs font-semibold f-body bg-muted text-muted-foreground border border-border disabled:cursor-not-allowed"
          >
            {draftPending ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
            {draftPending ? 'Drafting…' : 'Zaproponuj'}
          </Button>
          {draftError != null && (
            <p className="text-[11px] f-body mt-1 text-destructive">{draftError}</p>
          )}
        </div>
      )}

      {/* Message body — hidden for WA template path */}
      {!isTemplatePath && (
        <div>
          <label className="text-[10px] font-bold uppercase tracking-[0.14em] f-body mb-1.5 block text-muted-foreground">
            Message
          </label>
          <Textarea
            value={body}
            onChange={e => setBody(e.target.value)}
            placeholder={`Write your message to ${counterpart === 'guide' ? (guideFirstName ?? 'the guide') : anglerFirstName}…`}
            className="min-h-[300px] resize-y"
          />
          {channel === 'whatsapp' && (
            <p className={cn(
              'text-[10px] f-body mt-1 text-right',
              body.length > 4096 ? 'text-destructive' : 'text-muted-foreground/50',
            )}>
              {body.length}/4096
            </p>
          )}
        </div>
      )}

      {/* Files — e-mail to the client only */}
      {(toClientByEmail || files.length > 0) && (
        <div>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            accept=".pdf,.jpg,.jpeg,.png,.heic,.webp,.docx,.xlsx"
            onChange={e => void attach(Array.from(e.target.files ?? []))}
          />
          {toClientByEmail && (
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="xs" disabled={uploading} onClick={() => fileInput.current?.click()}>
                {uploading ? <Loader2 size={11} className="animate-spin" /> : <Paperclip size={11} />}
                {uploading ? 'Uploading…' : 'Attach'}
              </Button>
              <p className="text-[11px] f-body text-muted-foreground">or drop files here · {ATTACHMENT_TYPES_TEXT} · 25 MB in total</p>
            </div>
          )}
          {files.length > 0 && (
            <ul className="mt-2 space-y-1">
              {files.map(file => (
                <li key={file.path} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-muted/50 border border-border/50 text-xs f-body">
                  <Paperclip size={11} className="flex-shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-foreground">{file.name}</span>
                  <span className="flex-shrink-0 text-muted-foreground">{fileSizeText(file.size)}</span>
                  <Button type="button" variant="ghost" size="xs" onClick={() => detach(file.path)} aria-label={`Remove ${file.name}`}>
                    <X size={11} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {filesMisplaced && (
            <p className="text-[11px] f-body mt-1 text-destructive">Files go only with an e-mail to the client. Remove them or switch back.</p>
          )}
          {fileError != null && (
            <p className="text-[11px] f-body mt-1 text-destructive">{fileError}</p>
          )}
        </div>
      )}

      {error != null && (
        <p className="text-xs f-body text-destructive">{error}</p>
      )}

      <Button
        type="button"
        onClick={handleSend}
        disabled={isPending || !canSend}
        className="w-full flex items-center justify-center gap-2 h-auto py-2.5 rounded-xl text-xs font-bold f-body bg-muted text-foreground border border-border disabled:cursor-not-allowed disabled:opacity-40"
      >
        {isPending && <Loader2 size={12} className="animate-spin" />}
        {isPending
          ? 'Sending…'
          : isTemplatePath
            ? 'Send Template →'
            : 'Send Message →'}
      </Button>
    </div>
  )
}
