import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.SENTRY_DSN,

  tracesSampleRate: 0.1,

  enabled: !!process.env.SENTRY_DSN,

  tunnel: '/monitoring',

  integrations: [
    // Replaces the default one of the same name, with its own setting for Next.js kept. By default Sentry
    // keeps the first 10 kB of a request's body: never those of client screenshots (FA-A.37).
    Sentry.httpIntegration({
      disableIncomingRequestSpans: true,
      ignoreIncomingRequestBody:   url => url.includes('/api/conversation-read'),
    }),
  ],
})
