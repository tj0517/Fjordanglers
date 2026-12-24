import type { CardMessage } from '@fa/core/inquiries/card'
import { ROW, ROWS } from '@/components/ui/table'
import { momentText } from '@/lib/inquiry-list'
import { MessageFiles } from './message-files'
import { AUTHORS, ChannelIcon, FORM_LABEL } from './message-meta'
import { MessageText } from './message-text'

/** The whole conversation, oldest first; only the last message is never collapsed. */
export function Thread({ inquiryId, messages, now }: { inquiryId: string; messages: CardMessage[]; now: number }) {
  if (messages.length === 0) return null
  return (
    <section aria-label="Conversation">
      <ol className={ROWS}>
        {messages.map((message, index) => (
          <li key={message.id} data-message={message.id} className={ROW}>
            <p className="flex items-center gap-2">
              <ChannelIcon channel={message.channel} />
              <span className="font-semibold">{message.channel === 'form' ? FORM_LABEL : AUTHORS[message.from]}</span>
              <time dateTime={message.at} className="ml-auto text-right text-[12.5px] text-muted">{momentText(message.at, now)}</time>
            </p>
            <MessageText text={message.text} collapsible={index < messages.length - 1} />
            {message.files.length > 0 && <MessageFiles inquiryId={inquiryId} messageId={message.id} files={message.files} />}
          </li>
        ))}
      </ol>
    </section>
  )
}
