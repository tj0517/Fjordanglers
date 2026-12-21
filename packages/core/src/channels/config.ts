/**
 * What the channel adapters need from the app that sends — the package reads no environment variable.
 * The app builds one `ChannelConfig` and passes it to `sendMessage()`; apps/web does it in
 * src/lib/core-deps.ts. Values are read at send time, so an implementation may use getters.
 */

export interface EmailConfig {
  /** Sender, `Name <address>`. */
  from:        string
  /** Resend key. Without one nothing is sent and a fake result is returned, as with `isFaked()`. */
  apiKey:      string | undefined
  /** The app's "do not really send" switch (RESEND_DEV_FAKE in apps/web). */
  isFaked:     () => boolean
  /** One log line for a send skipped by `isFaked()`. */
  logFakeSend: (type: string, to: string) => void
}

export interface WhatsappConfig {
  phoneNumberId: string | undefined
  accessToken:   string | undefined
}

export interface InstagramConfig {
  accessToken: string | undefined
}

/** Twilio (FA-A.24). Without all three values SMS is "not configured" and nothing is sent. */
export interface SmsConfig {
  accountSid: string | undefined
  authToken:  string | undefined
  /** The Twilio number texts come from, `+1…`. */
  from:       string | undefined
  /** The app's "do not really send" switch (PROVIDERS_DEV_FAKE in apps/web). */
  isFaked:    () => boolean
  /** One log line for a send skipped by `isFaked()`; gets a masked number. */
  logFakeSend: (type: string, to: string) => void
}

export interface ChannelConfig {
  email:     EmailConfig
  whatsapp:  WhatsappConfig
  instagram: InstagramConfig
  sms:       SmsConfig
}
