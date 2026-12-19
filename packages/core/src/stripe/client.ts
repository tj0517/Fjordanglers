/**
 * Stripe server-side client. The app passes its secret key and keeps the one instance:
 * apps/web does it in src/lib/core-deps.ts.
 *
 * SERVER-ONLY: no `browser` export (package.json), so a Client Component that imports it fails the build.
 */

import Stripe from 'stripe'
import { SITE_URL } from '@fa/db/shared/site'

export function createStripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, {
    // Pinned to the version shipped with stripe@20.4.0
    apiVersion: '2026-02-25.clover',
    typescript: true,
    // Identify the platform in Stripe logs
    appInfo: {
      name: 'FjordAnglers',
      version: '0.1.0',
      url: SITE_URL,
    },
  })
}
