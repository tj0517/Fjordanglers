'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  listBotHistory,
  listBotTryInquiries,
  restoreBotInstruction,
  saveBotInstruction,
  tryBotInstruction,
} from '@/actions/bot-instructions'
import type { ActiveKnowledgeEntry, KnowledgeHistoryEntry, RecentInquiry } from '@fa/db/agent-knowledge'
// ↑ type-only: used only for prop types; the runtime never imports the server module.
import { Button, CARD, EYEBROW, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'

type Kind = 'instructions' | 'tone'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function formatName(name: string | null): string {
  return name ?? '—'
}

// ─── History panel ─────────────────────────────────────────────────────────────

function HistoryPanel({
  entryId,
  onRestore,
  onView,
  restoring,
}: {
  entryId:   string
  onRestore: (body: string) => void
  onView:    (body: string) => void
  restoring: boolean
}) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<KnowledgeHistoryEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, startLoading] = useTransition()

  function toggle() {
    if (!open && entries == null) {
      startLoading(async () => {
        const result = await listBotHistory({ id: entryId })
        if (result.ok) {
          setEntries(result.entries)
          setError(null)
        } else {
          setError(result.message)
        }
      })
    }
    setOpen(o => !o)
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        className="text-[13px] text-primary underline-offset-2 hover:underline"
        disabled={restoring}
      >
        Change history {open ? '▲' : '▼'}
      </button>

      {open && (
        <div className={`mt-3 ${CARD} divide-y divide-line`}>
          {loading && (
            <p className="px-4 py-3 text-[13px] text-muted">Loading…</p>
          )}
          {error != null && (
            <p className="px-4 py-3 text-[13px] text-danger">{error}</p>
          )}
          {!loading && entries != null && entries.length === 0 && (
            <p className="px-4 py-3 text-[13px] text-muted">No changes recorded yet.</p>
          )}
          {!loading && entries != null && entries.map(entry => (
            <div key={`${entry.auditId}-${entry.isInitial ? 'init' : 'change'}`} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-[13px] text-muted">
                {entry.isInitial
                  ? <span className="text-subtle">Original version</span>
                  : <>{formatDate(entry.changedAt)}, {formatName(entry.changedByName)}</>}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" onClick={() => onView(entry.body)}>View</Button>
                <Button size="sm" tone="primary" onClick={() => onRestore(entry.body)} disabled={restoring}>
                  {restoring ? 'Restoring…' : 'Restore'}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Main editor ───────────────────────────────────────────────────────────────

export function InstructionsEditor({
  kind,
  initialEntry,
  noEntry,
}: {
  kind:          Kind
  initialEntry:  ActiveKnowledgeEntry | null
  noEntry:       boolean
}) {
  const router = useRouter()
  const [body, setBody] = useState(initialEntry?.body ?? '')
  const [savedBody, setSavedBody] = useState(initialEntry?.body ?? '')
  const [updatedAt, setUpdatedAt] = useState(initialEntry?.updatedAt ?? '')
  const [message, setMessage] = useState<{ tone: 'error' | 'done'; text: string } | null>(null)

  // Try-out state
  const [inquiries, setInquiries] = useState<RecentInquiry[] | null>(null)
  const [inquiriesError, setInquiriesError] = useState<string | null>(null)
  const [selectedInquiryId, setSelectedInquiryId] = useState<string>('')
  const [tryResult, setTryResult] = useState<string | null>(null)
  const [tryError, setTryError] = useState<string | null>(null)

  // View overlay (from history)
  const [viewBody, setViewBody] = useState<string | null>(null)

  const [saving, startSaving] = useTransition()
  const [trying, startTrying] = useTransition()
  const [restoring, startRestoring] = useTransition()

  const dirty = body !== savedBody

  // Load inquiries on mount for the try-out dropdown
  useEffect(() => {
    listBotTryInquiries().then(result => {
      if (result.ok) {
        setInquiries(result.inquiries)
        if (result.inquiries.length > 0) setSelectedInquiryId(result.inquiries[0].id)
      } else {
        setInquiriesError(result.message)
      }
    }).catch(() => { setInquiriesError('Could not load inquiries.') })
  }, [])

  if (noEntry || initialEntry == null) {
    return (
      <>
        <PageHeader
          crumbs={[['Bot settings', '/bot-settings'], [kind === 'instructions' ? 'Instructions' : 'Tone']]}
          label="FjordAnglers Admin"
          title="Bot settings"
        />
        <PageBody>
          <p className="text-[13.5px] text-muted">
            There is no single active {kind} entry. Open the{' '}
            <a href="/admin/knowledge" className="text-primary underline">old panel</a>
            {' '}and make sure exactly one {kind} entry is active.
          </p>
        </PageBody>
      </>
    )
  }

  const lastChange = initialEntry.updatedBy != null
    ? `Last change: ${initialEntry.updatedBy}${initialEntry.updatedAt ? ', ' + formatDate(initialEntry.updatedAt) : ''}`
    : null

  function save() {
    setMessage(null)
    if (!body.trim()) { setMessage({ tone: 'error', text: 'The text cannot be empty.' }); return }
    startSaving(async () => {
      const result = await saveBotInstruction({ id: initialEntry!.id, body, expectedUpdatedAt: updatedAt })
      if (result.ok) {
        setSavedBody(body)
        setMessage({ tone: 'done', text: 'Saved. The bot uses this text from the next draft on.' })
        router.refresh()
      } else if (result.conflict) {
        setMessage({ tone: 'error', text: result.message })
        router.refresh()
      } else {
        setMessage({ tone: 'error', text: result.message })
      }
    })
  }

  function tryOut() {
    if (!selectedInquiryId) return
    setTryResult(null)
    setTryError(null)
    startTrying(async () => {
      const result = await tryBotInstruction({ inquiryId: selectedInquiryId, kind, body })
      if (result.ok) {
        setTryResult(result.text)
      } else {
        setTryError(result.message)
      }
    })
  }

  function restore(restoreBody: string) {
    setMessage(null)
    startRestoring(async () => {
      const result = await restoreBotInstruction({ id: initialEntry!.id, body: restoreBody })
      if (result.ok) {
        setBody(restoreBody)
        setSavedBody(restoreBody)
        setMessage({ tone: 'done', text: 'Restored.' })
        router.refresh()
      } else {
        setMessage({ tone: 'error', text: result.message })
      }
    })
  }

  return (
    <>
      <PageHeader
        crumbs={[['Bot settings', '/bot-settings'], [kind === 'instructions' ? 'Instructions' : 'Tone']]}
        label="FjordAnglers Admin"
        title={kind === 'instructions' ? 'Instructions' : 'Tone'}
        sub={lastChange ?? undefined}
      />
      <PageBody>
        <p className="text-[12.5px] text-muted">
          Some rules are fixed in code — for example, never promising that a guide is free on a date — and this text does not change them.
        </p>

        <div>
          <label htmlFor="bot-body" className={SMALL_LABEL}>
            {kind === 'instructions' ? 'Instructions' : 'Tone of voice'}
          </label>
          <textarea
            id="bot-body"
            value={body}
            onChange={e => { setMessage(null); setBody(e.target.value) }}
            rows={20}
            className={`${INPUT} resize-y font-mono text-[12.5px] lg:text-[12.5px]`}
            disabled={saving || restoring}
          />
        </div>

        {/* Try-out */}
        <div className="flex flex-col gap-3">
          <span className={EYEBROW}>Try it on an inquiry</span>
          <div className="flex flex-wrap items-center gap-2">
            {inquiriesError != null && (
              <span className="text-[12.5px] text-danger">{inquiriesError}</span>
            )}
            {inquiries != null && (
              <select
                value={selectedInquiryId}
                onChange={e => setSelectedInquiryId(e.target.value)}
                className={`${INPUT} max-w-xs`}
                disabled={trying}
              >
                {inquiries.length === 0 && (
                  <option value="">No inquiries yet</option>
                )}
                {inquiries.map(inq => (
                  <option key={inq.id} value={inq.id}>
                    {inq.anglerName ?? '—'}{inq.country ? ` · ${inq.country}` : ''} · {formatDate(inq.createdAt)}
                  </option>
                ))}
              </select>
            )}
            <Button
              onClick={tryOut}
              disabled={trying || !selectedInquiryId || !body.trim()}
            >
              {trying ? 'Drafting…' : 'Try'}
            </Button>
          </div>

          {trying && (
            <p className="text-[12.5px] text-muted">Generating draft — this takes about 10–20 seconds…</p>
          )}

          {tryError != null && (
            <p className="text-[12.5px] text-danger" role="alert">{tryError}</p>
          )}

          {tryResult != null && (
            <div className={`${CARD} p-4`}>
              <p className={`${SMALL_LABEL} mb-2`}>Draft the bot would write (not sent, not saved)</p>
              <pre className="whitespace-pre-wrap text-[12.5px] text-primary">{tryResult}</pre>
            </div>
          )}
        </div>

        {/* View overlay from history */}
        {viewBody != null && (
          <div className={`${CARD} p-4`}>
            <div className="mb-2 flex items-center justify-between">
              <span className={SMALL_LABEL}>Historical version</span>
              <button
                type="button"
                onClick={() => setViewBody(null)}
                className="text-[12px] text-muted hover:text-primary"
              >
                Close ✕
              </button>
            </div>
            <pre className="whitespace-pre-wrap text-[12.5px] text-primary">{viewBody}</pre>
          </div>
        )}

        {/* Save + message */}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            tone="accent"
            onClick={save}
            disabled={saving || restoring || !dirty || !body.trim()}
          >
            {saving ? 'Saving…' : 'Save'}
          </Button>
          {message != null && (
            <span
              role="status"
              className={`text-[13px] ${message.tone === 'error' ? 'text-danger' : 'text-primary'}`}
            >
              {message.text}
            </span>
          )}
        </div>

        {/* History */}
        <HistoryPanel
          entryId={initialEntry.id}
          onView={setViewBody}
          onRestore={restore}
          restoring={restoring}
        />
      </PageBody>
    </>
  )
}
