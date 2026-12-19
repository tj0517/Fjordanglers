/**
 * Instagram channel adapter — FA-1.13.
 *
 * Stub adapter that compiles and runs without INSTAGRAM_ACCESS_TOKEN.
 * enabled(config) tells whether a token was given.
 * send() throws a readable error even when enabled is false.
 * Full implementation ships with Meta business verification (O-16).
 */

import type { InstagramConfig } from './config'
import type { ChannelAdapter, InboundMessage, SendParams, SendResult } from './types'

export const instagramAdapter: ChannelAdapter<InstagramConfig> & { enabled(config: InstagramConfig): boolean } = {
  enabled(config: InstagramConfig): boolean {
    return Boolean(config.accessToken)
  },

  canSendFreeform(_lastInboundAt: Date | null): boolean {
    return false
  },

  async send(_params: SendParams, _config: InstagramConfig): Promise<SendResult> {
    throw new Error(
      '[instagram-adapter] Instagram channel is not configured. ' +
      'Set INSTAGRAM_ACCESS_TOKEN to enable this channel.',
    )
  },

  parseInbound(_raw: Record<string, unknown>): InboundMessage | null {
    return null
  },
}
