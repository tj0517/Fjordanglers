import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import { ARTICLE_PREVIEW_PATH } from "../../packages/db/src/shared/blog/preview";
import { PANEL_URL } from "../../packages/db/src/shared/site";

// `next dev` only (FA-7.02, tj 2026-12-06): photos uploaded to the local Supabase stack
// (http://127.0.0.1:<api port>/storage/…) render through next/image, so a page built from sections can be
// walked locally with its photos. The port is the local stack's own: a lane's (FA-1.67,
// `.env.development.local` from `scripts/lane.sh`) when NEXT_PUBLIC_SUPABASE_URL is local, otherwise
// the default stack's 54421, as before. Next 16 refuses to optimise images from a local IP unless
// `dangerouslyAllowLocalIP` is set, so that is development-only as well. `next build` / production
// run with NODE_ENV=production and get neither — the production image config is unchanged.
const isDev = process.env.NODE_ENV === "development";
function localSupabasePort(): string {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    const local = url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
    return local && url.port !== "" ? url.port : "54421";
  } catch {
    return "54421";
  }
}
const localSupabaseImages = isDev
  ? [
      { protocol: "http" as const, hostname: "127.0.0.1", port: localSupabasePort(), pathname: "/storage/v1/object/public/**" },
      { protocol: "http" as const, hostname: "localhost", port: localSupabasePort(), pathname: "/storage/v1/object/public/**" },
    ]
  : [];

// Local storage is http, and an article's photo has to be https or a path on the site (FA-A.39): there the
// photo is kept as its path in storage, and the site passes that path on. Never on a deployment.
const localStorageUrl = /^http:\/\/(127\.0\.0\.1|localhost):\d+/.exec(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")?.[0];
const PUBLIC_OBJECTS = "/storage/v1/object/public/:path*";

const nextConfig: NextConfig = {
  // The inquiry engine (FA-A.05) and the data layer (FA-A.02) are workspace packages of plain TypeScript, compiled with the app.
  transpilePackages: ['@fa/core', '@fa/db', '@fa/ui'],
  allowedDevOrigins: ['192.168.1.62'],
  // FA-7.05: the OSM waters catalog is read from disk by the admin's water actions (@fa/db/cms/map-catalog).
  outputFileTracingIncludes: {
    '/admin/pages/**': ['../../packages/db/data/map/iceland-catalog.json'],
    // FA-7.22: the letters and the logo on a newsletter's top graphic (lib/newsletter/graphic.ts).
    '/api/panel-newsletter': ['./src/lib/newsletter/fonts/*.ttf', './public/brand/white-logo.png'],
  },
  // The article preview is drawn inside the new panel's editor, and nowhere else (FA-A.39).
  async headers() {
    const panels = process.env.VERCEL_ENV === "production" ? PANEL_URL : `${PANEL_URL} http://localhost:*`;
    return [{ source: ARTICLE_PREVIEW_PATH, headers: [{ key: "Content-Security-Policy", value: `frame-ancestors ${panels}` }] }];
  },
  async rewrites() {
    return localStorageUrl == null ? [] : [{ source: PUBLIC_OBJECTS, destination: `${localStorageUrl}${PUBLIC_OBJECTS}` }];
  },
  async redirects() {
    return [
      { source: '/terms',        destination: '/legal/terms-of-service', permanent: true },
      { source: '/privacy',      destination: '/legal/privacy-policy',   permanent: true },
      // Guide application funnel removed in FA-1.06 (leads table archived, 0 rows).
      // The page had a canonical and is indexed — keep the URL alive with a 301.
      { source: '/guides/apply', destination: '/guides',                 permanent: true },
      // The guide overview page was removed in FA-M.08 (tj decision E1 B): the dashboard opens on
      // the assignments list. Temporary, so a later landing page (FA-M.13) can take /dashboard back.
      { source: '/dashboard',    destination: '/dashboard/trips',        permanent: false },
    ]
  },
  images: {
    ...(isDev ? { dangerouslyAllowLocalIP: true } : {}),
    remotePatterns: [
      ...localSupabaseImages,
      // Unsplash — demo/seed images
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      // Supabase Storage — raw objects
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      // Supabase Image Transformations — resized/converted via render API
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/render/image/public/**",
      },
    ],
  },
};

export default withSentryConfig(nextConfig, {
  // Suppresses Sentry CLI output during build
  silent: !process.env.CI,

  // Route Sentry traffic through /monitoring to bypass ad-blockers
  tunnelRoute: "/monitoring",

  // Hide source maps from browser devtools
  sourcemaps: {
    disable: false,
    deleteSourcemapsAfterUpload: true,
  },

  // Disable Sentry when DSN is not configured (safe local dev / CI without key)
  disableLogger: true,
});
