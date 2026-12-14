/**
 * Console channel — FA-S.01. A dev adapter for the Closer: `send` prints the message to the
 * server log instead of sending it. Nothing leaves the machine. The recipient is masked to its
 * last 3 characters, so no phone number reaches a log.
 */

import type { ChannelAdapter, InboundMessage, SendParams, SendResult } from './types'

export function maskRecipient(to: string): string {
  return to.length <= 3 ? '***' : `***${to.slice(-3)}`
}

export const consoleAdapter: ChannelAdapter = {
  canSendFreeform(): boolean {
    return true
  },

  async send(params: SendParams): Promise<SendResult> {
    console.log(`[channel:console] → ${maskRecipient(params.to)}\n${params.body}`)
    return { externalId: null, threadKey: params.threadKey ?? null }
  },

  /** Nothing arrives through the console; inbound comes from a real channel's webhook. */
  parseInbound(): InboundMessage | null {
    return null
  },
}
