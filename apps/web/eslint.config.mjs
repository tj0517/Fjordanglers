import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { supabaseBoundary } from "../../eslint.boundaries.mjs";

// Files that still import @supabase/* directly (FA-A.02, 2026-12-19). The list may only shrink: new
// code uses @fa/db. Clean-up is tracked in docs/deferred-tasks.md.
const DIRECT_SUPABASE_IMPORTS = [
  "scripts/cms-content/copy-photos.mjs",
  "scripts/proofs/fa-1.03-walk.mts",
  "scripts/proofs/fa-1.12-walk.mts",
  "scripts/upload-landing-photos.mjs",
  "src/actions/__tests__/blog-actions.test.ts",
  "src/actions/__tests__/experience-guides-sync.test.ts",
  "src/actions/__tests__/experience-pages-v2.test.ts",
  "src/actions/__tests__/guide-accounts.test.ts",
  "src/actions/__tests__/hub-actions.test.ts",
  "src/actions/__tests__/hub-season-calendar-actions.test.ts",
  "src/actions/__tests__/hub-season-calendars-named.test.ts",
  "src/actions/__tests__/landing-actions.test.ts",
  "src/actions/__tests__/landing-shared-actions.test.ts",
  "src/actions/__tests__/landing-shared-storage.test.ts",
  "src/actions/__tests__/landing-upload-storage.test.ts",
  "src/actions/__tests__/map-waters-actions.test.ts",
  "src/actions/__tests__/offer-stages.test.ts",
  "src/actions/__tests__/payment-link-details.test.ts",
  "src/actions/__tests__/profiles-role.test.ts",
  "src/actions/__tests__/push-subscriptions.test.ts",
  "src/actions/__tests__/request-reminder-action.test.ts",
  "src/actions/__tests__/saveTripDetails.test.ts",
  "src/actions/__tests__/send-guide-request-push.test.ts",
  "src/actions/__tests__/send-guide-request-warning.test.ts",
  "src/actions/__tests__/send-guide-request.test.ts",
  "src/actions/__tests__/signUp.test.ts",
  "src/actions/__tests__/storage-picker-actions.test.ts",
  "src/app/(hub)/[destination]/[page]/__tests__/landing-route.test.tsx",
  "src/app/api/inquiries/__tests__/route-cms-page.test.ts",
  "src/app/api/inquiries/__tests__/route-no-offer.test.ts",
  "src/app/api/inquiries/__tests__/route-suggestion.test.ts",
  "src/lib/__tests__/autoSendGuardQueries.test.ts",
  "src/lib/__tests__/guideContactsRls.test.ts",
  "src/lib/calendar/__tests__/calendar-sync.test.ts",
  "src/lib/calendar/__tests__/connect-calendar.test.ts",
  "src/lib/calendar/__tests__/google-calendar.test.ts",
  "src/lib/calendar/connections.ts",
  "src/lib/calendar/google-connect.ts",
  "src/lib/events/__tests__/inquiry-events-access.test.ts",
  "src/lib/events/emit.ts",
  "src/lib/guide-panel/__tests__/guide-panel.test.ts",
  "src/lib/guide-requests/__tests__/guide-requests.test.ts",
  "src/lib/guide-requests/__tests__/request-page.test.ts",
  "src/lib/guide-requests/page.ts",
  "src/lib/guide-requests/reminder.ts",
  "src/lib/guide-requests/requests.ts",
  "src/lib/guide-requests/send.ts",
  "src/lib/messages/send.ts",
  "src/lib/metrics/channel.test.ts",
  "src/lib/push/__tests__/web-push-notify.test.ts",
  "src/lib/push/guide-request-push.ts",
  "src/lib/push/subscriptions.ts",
  "src/lib/redirects/__tests__/landing-page-visible.test.ts",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  supabaseBoundary({ allowFiles: DIRECT_SUPABASE_IMPORTS }),
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local agent proofs: one-off walk and screenshot scripts, not app code.
    ".fa-proofs/**",
  ]),
]);

export default eslintConfig;
