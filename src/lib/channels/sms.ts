/**
 * SMS channel — STUB (FA-S.01). The real adapter is FA-S.02: tj's phone through a bridge on the
 * Mac, or a provider number; the interface is the same either way. Until then `send` refuses,
 * so nothing can go out by accident, and `parseInbound` recognises nothing.
 */

import type { ChannelAdapter, InboundMessage, SendResult } from './types'

class SmsNotImplementedError extends Error {
  constructor() {
    super('SMS channel is not implemented yet (FA-S.02)')
    this.name = 'SmsNotImplementedError'
  }
}

export const smsAdapter: ChannelAdapter = {
  canSendFreeform(): boolean {
    return true
  },

  async send(): Promise<SendResult> {
    throw new SmsNotImplementedError()
  },

  parseInbound(): InboundMessage | null {
    return null
  },
}
