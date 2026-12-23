'use client'

import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import type { ConversationView } from '@fa/db/archive/guide-messages'
import { readSourceConversation } from '@/actions/guides'
import { readLocationConversation } from '@/actions/locations'
import { channelText, counted } from '@/lib/archive-text'
import { messageTimeText, shortDayText } from '@/lib/guide-text'
import type { SourceView } from '@/lib/guide-view'

/** Opens the conversation behind a quoted message (FA-A.15); absent outside a card. */
const OpenSource = createContext<((messageId: string) => void) | null>(null)

/** Where a value came from: channel, date and quote. A quoted message opens its conversation beside the card. */
export function Source({ source }: { source: SourceView }) {
  const open = useContext(OpenSource)
  const words = <>{source.text}{source.quote != null && <> · «{source.quote}»</>}</>
  if (source.messageId == null || open == null) return <p className="break-words text-[12.5px] text-muted">{words}</p>
  const messageId = source.messageId
  return (
    <p className="break-words text-[12.5px] text-muted">
      <button
        type="button" onClick={() => open(messageId)} data-source={messageId}
        className="cursor-pointer text-left underline underline-offset-2 hover:text-primary"
      >
        {words}
      </button>
    </p>
  )
}

type Panel = { messageId: string; conversation: ConversationView | null | 'loading' | 'failed' }

/** The card's side panel: the whole conversation, read-only, scrolled to the quoted message. */
export function SourcePanel({ card, children }: { card: { guideId: string } | { locationId: string }; children: ReactNode }) {
  const [panel, setPanel] = useState<Panel | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  function open(messageId: string) {
    setPanel({ messageId, conversation: 'loading' })
    const read = 'guideId' in card ? readSourceConversation({ ...card, messageId }) : readLocationConversation({ ...card, messageId })
    read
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
          className="fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-full max-w-xl bg-surface p-0 text-primary shadow-pop backdrop:bg-scrim/50"
        >
          <Conversation card={card} panel={panel} onClose={() => dialog.current?.close()} />
        </dialog>
      )}
    </OpenSource.Provider>
  )
}

function Conversation({ card, panel, onClose }: { card: ComponentProps<typeof SourcePanel>['card']; panel: Panel; onClose: () => void }) {
  const quoted = useRef<HTMLLIElement>(null)
  const { conversation } = panel
  useEffect(() => { quoted.current?.scrollIntoView({ block: 'center' }) }, [conversation])

  const header = typeof conversation === 'object' && conversation != null
    ? [channelText(conversation.channel), conversation.title, counted(conversation.messages.length, 'message'), `imported ${shortDayText(conversation.importedAt)}`].join(' · ')
    : 'Conversation'
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
        <p className="break-words text-sm font-semibold">{header}</p>
        <button type="button" aria-label="Close" onClick={onClose} className="-m-3 flex size-11 shrink-0 cursor-pointer items-center justify-center text-lg leading-none text-muted hover:text-primary">×</button>
      </div>
      {conversation === 'loading' && <p className="px-5 py-4 text-sm text-muted">Loading…</p>}
      {conversation === 'failed' && <p role="alert" className="px-5 py-4 text-sm text-danger">The conversation could not be loaded. Please try again.</p>}
      {conversation === null && <p className="px-5 py-4 text-sm text-muted">This message is no longer in the conversations of {'guideId' in card ? 'this guide' : 'any guide'}.</p>}
      {typeof conversation === 'object' && conversation != null && (
        <ol className="flex-1 overflow-y-auto px-3 py-3">
          {conversation.messages.map(m => {
            const isQuoted = m.id === panel.messageId
            return (
              <li
                key={m.id} ref={isQuoted ? quoted : undefined} data-quoted={isQuoted || undefined}
                className={`grid grid-cols-[6.5rem_5rem_1fr] gap-x-3 rounded-control px-2 py-1.5 text-sm ${isQuoted ? 'border-l-4 border-primary bg-selected' : ''}`}
              >
                <span className="text-xs text-muted">{messageTimeText(m.occurredAt)}</span>
                <span className="min-w-0 truncate text-xs font-semibold text-subtle">{m.author}</span>
                <span className="min-w-0 whitespace-pre-wrap break-words">{m.body}</span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
