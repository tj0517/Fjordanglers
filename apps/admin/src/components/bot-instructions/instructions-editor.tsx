'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  listBotHistory,
  listBotTryInquiries,
  restoreBotInstruction,
  saveBotInstruction,
  tryBotInstruction,
  type HistoryResult,
  type LoadResult,
  type SaveResult,
  type TryResult,
} from '@/actions/bot-instructions'
import type { ActiveKnowledgeEntry, KnowledgeHistoryEntry, RecentInquiry } from '@fa/db/agent-knowledge'
// ↑ type-only import — runtime never imports the server module.
import { Button, CARD, EYEBROW, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { Tabs } from '@/components/ui/tabs'

type Kind = 'instructions' | 'tone'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function nameOf(name: string | null): string {
  return name ?? '—'
}

// ─── Unsaved-changes guard ──────────────────────────────────────────────────────

function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!dirty) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
}

/** Returns true if the person confirmed discarding unsaved changes, or if there are none. */
function askDiscard(dirty: boolean): boolean {
  if (!dirty) return true
  return window.confirm('You have unsaved changes. Discard them and continue?')
}

// ─── History panel ─────────────────────────────────────────────────────────────

/**
 * Mounted once per active tab (key={activeKind} on the parent), so its entries
 * always belong to the right kind and reset when the tab changes.
 */
function HistoryPanel({
  kind,
  onRestore,
  onView,
  busy,
  refreshTick,
}: {
  kind:        Kind
  onRestore:   (auditId: string, isInitial: boolean) => void
  onView:      (body: string) => void
  /** All blocking states: switching, saving, restoring, trying. Disables restore button. */
  busy:        boolean
  refreshTick: number
}) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<KnowledgeHistoryEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, startLoading] = useTransition()

  const load = useCallback(() => {
    startLoading(async () => {
      const result = await listBotHistory({ kind })
        .catch((): HistoryResult => ({ ok: false, message: 'Connection error. Please try again.' }))
      if (result.ok) {
        setEntries(result.entries)
        setError(null)
      } else {
        setError(result.message)
      }
    })
  }, [kind])

  // Reload when open and either refreshTick changes (save/restore just happened)
  // or when first opened.
  useEffect(() => {
    if (open) load()
  }, [open, load, refreshTick])

  function toggle() {
    setOpen(o => !o)
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        className="text-[13px] text-primary underline-offset-2 hover:underline"
        disabled={busy}
      >
        Change history {open ? '▲' : '▼'}
      </button>

      {open && (
        <div className={`mt-3 ${CARD} divide-y divide-line`}>
          {loading && <p className="px-4 py-3 text-[13px] text-muted">Loading…</p>}
          {error != null && (
            <div className="flex items-center gap-3 px-4 py-3">
              <p className="text-[13px] text-danger">{error}</p>
              <button type="button" onClick={load} className="text-[12px] text-primary underline-offset-2 hover:underline">
                Retry
              </button>
            </div>
          )}
          {!loading && entries != null && entries.length === 0 && (
            <p className="px-4 py-3 text-[13px] text-muted">No changes recorded yet.</p>
          )}
          {!loading && entries != null && entries.map(entry => (
            <div key={`${entry.auditId}-${entry.isInitial}`} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-[13px] text-muted">
                {entry.isInitial
                  ? <span className="text-subtle">Original version</span>
                  : <>{formatDate(entry.changedAt)}, {nameOf(entry.changedByName)}</>}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" onClick={() => onView(entry.body)}>View</Button>
                <Button size="sm" tone="primary" onClick={() => onRestore(entry.auditId, entry.isInitial)} disabled={busy}>
                  Restore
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
  kind: initialKind,
  initialEntry,
  initialNoEntry,
  initialLoadError,
  oldPanelUrl,
}: {
  kind:             Kind
  initialEntry:     ActiveKnowledgeEntry | null
  /** True when there is no single active entry (zero or several). False for a DB error. */
  initialNoEntry:   boolean
  /** Non-null when the server-side initial load failed (DB / connection error). */
  initialLoadError: string | null
  /** Absolute URL to the site — used to build the old-panel link. */
  oldPanelUrl:      string
}) {
  const router = useRouter()

  // Active tab (B13: tab switch happens only once data arrives)
  const [activeKind, setActiveKind] = useState<Kind>(initialKind)
  const [switching, setSwitching] = useState(false)
  // B3: generation counter to discard late responses for a previous tab
  const switchGenRef = useRef(0)

  // Per-tab state (all reset on switchKind)
  const [entry, setEntry] = useState(initialEntry)
  const [body, setBody] = useState(initialEntry?.body ?? '')
  const [savedBody, setSavedBody] = useState(initialEntry?.body ?? '')
  const [updatedAt, setUpdatedAt] = useState(initialEntry?.updatedAt ?? '')
  // noEntry and loadError are per-tab state, not static props (B4: load error from page)
  const [noEntry, setNoEntry] = useState(initialNoEntry)
  const [loadError, setLoadError] = useState<string | null>(initialLoadError ?? null)

  // B10: last-change header state — updated after save/restore without a reload
  const [lastChangedBy, setLastChangedBy] = useState(initialEntry?.updatedBy ?? null)
  const [lastChangedAt, setLastChangedAt] = useState(initialEntry?.updatedAt ?? '')

  const [message, setMessage] = useState<{ tone: 'error' | 'done'; text: string } | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  // Try-out state
  const [inquiries, setInquiries] = useState<RecentInquiry[] | null>(null)
  const [inquiriesError, setInquiriesError] = useState<string | null>(null)
  const [selectedInquiryId, setSelectedInquiryId] = useState<string>('')
  const [tryResult, setTryResult] = useState<string | null>(null)
  const [tryError, setTryError] = useState<string | null>(null)

  // View overlay from history
  const [viewBody, setViewBody] = useState<string | null>(null)

  const [saving, startSaving] = useTransition()
  const [trying, startTrying] = useTransition()
  const [restoring, startRestoring] = useTransition()

  // B9: dirty comparison uses the raw body — no trim
  const dirty = body !== savedBody

  useUnsavedGuard(dirty)

  useEffect(() => {
    listBotTryInquiries()
      .then(result => {
        if (result.ok) {
          setInquiries(result.inquiries)
          if (result.inquiries.length > 0) setSelectedInquiryId(result.inquiries[0].id)
        } else {
          setInquiriesError(result.message)
        }
      })
      .catch(() => setInquiriesError('Could not load inquiries.'))
  }, [])

  // ─── Tab switch (kind, entry, text, version switch together) ────────────────

  // Applies a load result to all per-tab state at once.
  function applyKindResult(next: Kind, result: LoadResult) {
    setActiveKind(next)
    if (result.ok) {
      setEntry(result.entry); setBody(result.entry.body); setSavedBody(result.entry.body)
      setUpdatedAt(result.entry.updatedAt); setLastChangedBy(result.entry.updatedBy); setLastChangedAt(result.entry.updatedAt)
      setNoEntry(false); setLoadError(null)
    } else if (result.noEntry) {
      setEntry(null); setBody(''); setSavedBody(''); setUpdatedAt('')
      setLastChangedBy(null); setLastChangedAt('')
      setNoEntry(true); setLoadError(null)
    } else {
      setEntry(null); setBody(''); setSavedBody(''); setUpdatedAt('')
      setLastChangedBy(null); setLastChangedAt('')
      setNoEntry(false); setLoadError(result.message)
    }
  }

  async function switchKind(next: Kind) {
    // B1: block while any async operation is in flight, not just switching
    if (next === activeKind || switching || saving || trying || restoring) return
    if (!askDiscard(dirty)) return

    const gen = ++switchGenRef.current
    setSwitching(true)
    setMessage(null); setTryResult(null); setTryError(null); setViewBody(null)

    const { loadBotInstruction } = await import('@/actions/bot-instructions')
    const result = await loadBotInstruction({ kind: next })
      .catch((): LoadResult => ({ ok: false, noEntry: false, message: 'Connection error.' }))

    // Discard late responses: another switch started while this one was in flight.
    if (gen !== switchGenRef.current) return

    setSwitching(false)
    applyKindResult(next, result)
    // B13: use ?tab= (consistent with Tabs component and pickTab()).
    // Only update the URL when the content actually loaded; on error the error panel
    // must stay visible and router.replace would remount the component, clearing it.
    if (result.ok || result.noEntry) {
      router.replace(`/bot-settings/instructions${next === 'tone' ? '?tab=tone' : ''}`, { scroll: false })
    }
  }

  // B3: Retry on load error — load the current tab directly (no double-switch closure).
  function retryCurrentKind() {
    const kind = activeKind
    const gen = ++switchGenRef.current
    setSwitching(true); setLoadError(null)
    void (async () => {
      const { loadBotInstruction } = await import('@/actions/bot-instructions')
      const result = await loadBotInstruction({ kind })
        .catch((): LoadResult => ({ ok: false, noEntry: false, message: 'Connection error.' }))
      if (gen !== switchGenRef.current) return
      setSwitching(false)
      applyKindResult(kind, result)
      // B13: sync URL after a successful retry (the error path skipped router.replace).
      if (result.ok || result.noEntry) {
        router.replace(`/bot-settings/instructions${kind === 'tone' ? '?tab=tone' : ''}`, { scroll: false })
      }
    })()
  }

  // ─── Save ────────────────────────────────────────────────────────────────────

  function save() {
    if (!entry) return
    setMessage(null)
    // B9: check blank without trimming stored value
    if (!body.trim()) { setMessage({ tone: 'error', text: 'The text cannot be empty.' }); return }
    startSaving(async () => {
      const result = await saveBotInstruction({ id: entry.id, body, expectedUpdatedAt: updatedAt })
        .catch((): SaveResult => ({ ok: false, conflict: false, message: 'Connection error. Please try again.' }))
      if (result.ok) {
        // B9: setSavedBody(body) — no trim; dirty becomes false immediately
        setSavedBody(body)
        setUpdatedAt(result.newUpdatedAt)
        // B10: update last-change header
        setLastChangedAt(result.newUpdatedAt)
        setLastChangedBy(result.newUpdatedByName)
        setMessage({ tone: 'done', text: 'Saved. The bot uses this text from the next draft on.' })
        setRefreshTick(t => t + 1)
      } else if (result.conflict) {
        setMessage({ tone: 'error', text: result.message })
        router.refresh()
      } else {
        setMessage({ tone: 'error', text: result.message })
      }
    })
  }

  // ─── Try-out ─────────────────────────────────────────────────────────────────

  function tryOut() {
    if (!selectedInquiryId) return
    setTryResult(null)
    setTryError(null)
    startTrying(async () => {
      const result = await tryBotInstruction({ inquiryId: selectedInquiryId, kind: activeKind, body })
        .catch((): TryResult => ({ ok: false, message: 'Connection error. Please try again.' }))
      if (result.ok) {
        setTryResult(result.text)
      } else {
        setTryError(result.message)
      }
    })
  }

  // ─── Restore ─────────────────────────────────────────────────────────────────

  function restore(auditId: string, isInitial: boolean) {
    if (!entry) return
    // B4: ask to discard unsaved changes before restore
    if (!askDiscard(dirty)) return
    setMessage(null)
    startRestoring(async () => {
      const result = await restoreBotInstruction({ id: entry.id, auditId, isInitial, expectedUpdatedAt: updatedAt })
        .catch((): SaveResult => ({ ok: false, conflict: false, message: 'Connection error. Please try again.' }))
      if (result.ok) {
        // Reload fresh from server so the textarea shows the restored body exactly.
        const { loadBotInstruction } = await import('@/actions/bot-instructions')
        const loaded = await loadBotInstruction({ kind: activeKind }).catch(() => null)
        if (loaded?.ok) {
          setEntry(loaded.entry)
          setBody(loaded.entry.body)
          setSavedBody(loaded.entry.body)
          setUpdatedAt(loaded.entry.updatedAt)
        } else {
          // Fallback: use newUpdatedAt from restore result; body will be stale until reload.
          setUpdatedAt(result.newUpdatedAt)
        }
        // B10: update last-change header from restore result
        setLastChangedAt(result.newUpdatedAt)
        setLastChangedBy(result.newUpdatedByName)
        setMessage({ tone: 'done', text: 'Restored.' })
        setRefreshTick(t => t + 1)
      } else if (result.conflict) {
        setMessage({ tone: 'error', text: result.message })
        router.refresh()
      } else {
        setMessage({ tone: 'error', text: result.message })
      }
    })
  }

  // ─── Render ───────────────────────────────────────────────────────────────────

  const tabItems = [
    { key: 'instructions' as Kind, label: 'Instructions' },
    { key: 'tone' as Kind,         label: 'Tone' },
  ]

  const lastChangeLabel = lastChangedBy != null && lastChangedAt
    ? `Last change: ${lastChangedBy}, ${formatDate(lastChangedAt)}`
    : undefined

  const header = (
    <PageHeader
      crumbs={[['Bot settings', '/bot-settings'], ['Bot instructions']]}
      label="FjordAnglers Admin"
      title="Bot instructions"
      sub={lastChangeLabel}
      tabs={
        <Tabs
          items={tabItems}
          active={activeKind}
          path="/bot-settings/instructions"
          onPick={switchKind}
        />
      }
    />
  )

  // All blocking states: disables textarea, buttons, and history restore.
  const busy = switching || saving || restoring || trying

  // HistoryPanel gets key={activeKind} so it re-mounts on tab change and
  // never shows the previous tab's history entries.
  const historyPanel = entry != null ? (
    <HistoryPanel
      key={activeKind}
      kind={activeKind}
      onView={setViewBody}
      onRestore={restore}
      busy={busy}
      refreshTick={refreshTick}
    />
  ) : null

  // Load error (DB / connection error) — Retry loads the current tab directly
  if (loadError != null) {
    return (
      <>
        {header}
        <PageBody>
          <p className="text-[13.5px] text-danger" role="alert">{loadError}</p>
          <Button onClick={retryCurrentKind}>Retry</Button>
        </PageBody>
      </>
    )
  }

  // B4/B5: no-entry message (zero or several active entries)
  if (noEntry || (!switching && entry == null)) {
    return (
      <>
        {header}
        {switching
          ? <PageBody><p className="text-[13.5px] text-muted">Loading…</p></PageBody>
          : (
            <PageBody>
              <p className="text-[13.5px] text-muted">
                There is no single active {activeKind} entry. Open the{' '}
                <a href={`${oldPanelUrl}/admin/knowledge`} className="text-primary underline" target="_blank" rel="noreferrer">
                  old panel
                </a>
                {' '}and make sure exactly one {activeKind} entry is active.
              </p>
            </PageBody>
          )}
      </>
    )
  }

  return (
    <>
      {header}
      <PageBody>
        {/* B12: specific example in the disclaimer */}
        <p className="text-[12.5px] text-muted">
          Some rules are fixed in code — for example, the bot never promises that a guide is free on a date — and this text does not change them.
        </p>

        {switching && <p className="text-[12.5px] text-muted">Loading…</p>}

        <div>
          <label htmlFor="bot-body" className={SMALL_LABEL}>
            {activeKind === 'instructions' ? 'Instructions' : 'Tone of voice'}
          </label>
          <textarea
            id="bot-body"
            value={body}
            onChange={e => { setMessage(null); setBody(e.target.value) }}
            rows={20}
            className={`${INPUT} resize-y font-mono text-[12.5px] lg:text-[12.5px]`}
            disabled={busy}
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
                {inquiries.length === 0 && <option value="">No inquiries yet</option>}
                {inquiries.map(inq => (
                  <option key={inq.id} value={inq.id}>
                    {inq.anglerName ?? '—'}{inq.country ? ` · ${inq.country}` : ''} · {formatDate(inq.createdAt)}
                  </option>
                ))}
              </select>
            )}
            <Button onClick={tryOut} disabled={busy || !selectedInquiryId || !body.trim()}>
              {trying ? 'Drafting…' : 'Try'}
            </Button>
          </div>

          {trying && <p className="text-[12.5px] text-muted">Generating draft — this takes about 10–20 seconds…</p>}
          {tryError != null && <p className="text-[12.5px] text-danger" role="alert">{tryError}</p>}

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
              <button type="button" onClick={() => setViewBody(null)} className="text-[12px] text-muted hover:text-primary">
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
            disabled={busy || !dirty || !body.trim()}
          >
            {saving ? 'Saving…' : 'Save'}
          </Button>
          {message != null && (
            <span role="status" className={`text-[13px] ${message.tone === 'error' ? 'text-danger' : 'text-primary'}`}>
              {message.text}
            </span>
          )}
        </div>

        {/* History — key={activeKind} ensures fresh mount per tab (B1) */}
        {historyPanel}
      </PageBody>
    </>
  )
}
