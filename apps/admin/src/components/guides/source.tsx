'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { ConversationView } from '@fa/db/archive/guide-messages'
import { readSourceConversation } from '@/actions/guides'
import { channelText, counted } from '@/lib/archive-text'
import { messageTimeText, shortDayText } from '@/lib/guide-text'
import type { SourceView } from '@/lib/guide-view'

/** Opens the conversation behind a quoted message (FA-A.15); absent outside a card. */
const OpenSource = createContext<((messageId: string) => void) | null>(null)

/** Where a value came from: channel, date and quote. A quoted message opens its conversation beside the card. */
export function Source({ source }: { source: SourceView }) {
  const open = useContext(OpenSource)
  const words = <>{source.text}{source.quote != null && <> · «{source.quote}»</>}</>
  if (source.messageId == null || open == null) return <p className="text-xs f-body text-foreground/45 break-words">{words}</p>
  const messageId = source.messageId
  return (
    <p className="text-xs f-body text-foreground/45 break-words">
      <button
        type="button" onClick={() => open(messageId)} data-source={messageId}
        className="cursor-pointer text-left underline decoration-primary/20 underline-offset-2 hover:text-foreground hover:decoration-primary/50"
      >
        {words}
      </button>
    </p>
  )
}

type Panel = { messageId: string; conversation: ConversationView | null | 'loading' | 'failed' }

/** The card's side panel: the whole conversation, read-only, scrolled to the quoted message. */
export function SourcePanel({ guideId, children }: { guideId: string; children: ReactNode }) {
  const [panel, setPanel] = useState<Panel | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  function open(messageId: string) {
    setPanel({ messageId, conversation: 'loading' })
    readSourceConversation({ guideId, messageId })
      .then(conversation => setPanel(now => (now?.messageId === messageId ? { messageId, conversation } : now)))
      .catch(() => setPanel(now => (now?.messageId === messageId ? { messageId, conversation: 'failed' } : now)))
  }

  useEffect(() => {
    if (panel != null && dialog.current?.open === false) dialog.current.showModal()
  }, [panel])

  return (
    <OpenSource.Provider value={open}>
      {children}
      {panel != null && (
        <dialog
          ref={dialog} aria-label="Conversation" onClose={() => setPanel(null)}
          className="fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-full max-w-xl bg-white p-0 shadow-xl backdrop:bg-primary/25"
        >
          <Conversation panel={panel} onClose={() => dialog.current?.close()} />
        </dialog>
      )}
    </OpenSource.Provider>
  )
}

function Conversation({ panel, onClose }: { panel: Panel; onClose: () => void }) {
  const quoted = useRef<HTMLLIElement>(null)
  const { conversation } = panel
  useEffect(() => { quoted.current?.scrollIntoView({ block: 'center' }) }, [conversation])

  const header = typeof conversation === 'object' && conversation != null
    ? [channelText(conversation.channel), conversation.title, counted(conversation.messages.length, 'message'), `imported ${shortDayText(conversation.importedAt)}`].join(' · ')
    : 'Conversation'
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-primary/8 px-5 py-4">
        <p className="text-sm font-semibold f-body text-foreground break-words">{header}</p>
        <button type="button" aria-label="Close" onClick={onClose} className="cursor-pointer text-lg leading-none text-foreground/45 hover:text-foreground">×</button>
      </div>
      {conversation === 'loading' && <p className="px-5 py-4 text-sm f-body text-foreground/45">Loading…</p>}
      {conversation === 'failed' && <p role="alert" className="px-5 py-4 text-sm f-body text-[rgba(220,50,50,0.9)]">The conversation could not be loaded. Please try again.</p>}
      {conversation === null && <p className="px-5 py-4 text-sm f-body text-foreground/45">This message is no longer in this guide’s conversations.</p>}
      {typeof conversation === 'object' && conversation != null && (
        <ol className="flex-1 overflow-y-auto px-3 py-3">
          {conversation.messages.map(m => {
            const isQuoted = m.id === panel.messageId
            return (
              <li
                key={m.id} ref={isQuoted ? quoted : undefined} data-quoted={isQuoted || undefined}
                className={`grid grid-cols-[6.5rem_5rem_1fr] gap-x-3 rounded-lg px-2 py-1.5 text-sm f-body ${isQuoted ? 'border-l-4 border-accent bg-accent/10' : ''}`}
              >
                <span className="text-xs text-foreground/45 tabular-nums">{messageTimeText(m.occurredAt)}</span>
                <span className="min-w-0 truncate text-xs font-semibold text-foreground/70">{m.author}</span>
                <span className="min-w-0 whitespace-pre-wrap break-words text-foreground">{m.body}</span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
