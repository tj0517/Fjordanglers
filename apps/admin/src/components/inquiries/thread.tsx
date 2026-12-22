import type { CardMessage } from '@fa/core/inquiries/card'
import { CARD } from '@/components/ui/controls'
import { momentText } from '@/lib/inquiry-list'
import { AUTHORS, ChannelIcon, FORM_LABEL } from './message-meta'
import { MessageText } from './message-text'

/** The whole conversation, oldest first; only the last message is never collapsed. */
export function Thread({ messages, now }: { messages: CardMessage[]; now: number }) {
  if (messages.length === 0) return null
  return (
    <section aria-label="Conversation" className="mt-8">
      <ol className={`divide-y divide-primary/8 ${CARD}`}>
        {messages.map((message, index) => (
          <li key={message.id} data-message={message.id} className="px-4 py-3 text-sm f-body text-foreground lg:px-5">
            <p className="flex items-center gap-1.5">
              <ChannelIcon channel={message.channel} />
              <span className="font-semibold">{message.channel === 'form' ? FORM_LABEL : AUTHORS[message.from]}</span>
              <time dateTime={message.at} className="ml-auto text-right text-foreground/55">{momentText(message.at, now)}</time>
            </p>
            <MessageText text={message.text} collapsible={index < messages.length - 1} />
          </li>
        ))}
      </ol>
    </section>
  )
}
