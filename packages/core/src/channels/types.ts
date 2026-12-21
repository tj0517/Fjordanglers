/**
 * Channel adapter contract — FA-1.13.
 */

export interface SendResult {
  externalId: string | null
  threadKey: string | null
  /** Email only: the Message-ID a mailbox sees for this mail. Null when the provider does not have it yet. */
  messageId?: string | null
}

/** A file that goes out with an e-mail. */
export interface EmailAttachment {
  filename:    string
  /** The file, Base64. */
  content:     string
  contentType: string
}

export interface SendParams {
  to: string
  subject?: string
  body: string
  threadKey?: string | null
  /** Email only: Message-ID of the mail this one answers. */
  inReplyTo?: string | null
  /** Email only: Message-IDs of the thread so far, oldest first. */
  references?: readonly string[]
  /** Email only. */
  attachments?: readonly EmailAttachment[]
  /**
   * WA only: pre-approved Meta template name. Use when canSendFreeform returns false.
   */
  templateName?: string
  /**
   * WA only: timestamp of last inbound message on this inquiry/channel.
   */
  lastInboundAt?: Date | null
}

export interface InboundMessage {
  from: string
  body: string
  externalId: string | null
  occurredAt: Date
  media: Array<{ type: string; id: string }> | null
  threadKey: string | null
}

/** `Config`: what this channel needs to send (see ./config). */
export interface ChannelAdapter<Config> {
  canSendFreeform(lastInboundAt: Date | null): boolean
  send(params: SendParams, config: Config): Promise<SendResult>
  parseInbound(raw: Record<string, unknown>): InboundMessage | null
}
