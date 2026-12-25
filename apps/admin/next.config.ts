import type { NextConfig } from 'next'
import { NOINDEX } from './src/lib/noindex'

// Development only, as on the website: photos come from the local (or the lane's) Supabase, and Next
// refuses to optimise images from a local IP unless told otherwise.
const localStorage = process.env.NODE_ENV === 'development' && /^http:\/\/(127\.0\.0\.1|localhost):\d+/.exec(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')?.[0]

const nextConfig: NextConfig = {
  // The shared packages are plain TypeScript, compiled with the app.
  transpilePackages: ['@fa/core', '@fa/db', '@fa/ui'],
  // The OSM water catalog is read from disk (@fa/db/cms/map-catalog), which tracing does not see.
  outputFileTracingIncludes: { '/pages/**': ['../../packages/db/data/map/iceland-catalog.json'] },
  // The photos of the Pages editor: public objects in Supabase Storage.
  images: {
    dangerouslyAllowLocalIP: localStorage ? true : undefined,
    remotePatterns: [
      new URL('https://*.supabase.co/storage/v1/object/public/**'),
      ...(localStorage ? [new URL(`${localStorage}/storage/v1/object/public/**`)] : []),
    ],
  },
  // SCREENSHOTS_BODY_LIMIT: ten shrunk screenshots in one action (FA-A.37). Next's default is 1 MB; Vercel's limit is 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: 4_400_000 } },
  poweredByHeader: false,
  // Development only: Next's own badge sits in a corner; bottom-left it covered the menu's "Collapse" button.
  devIndicators: { position: 'bottom-right' },
  // The panel is never indexed: every response, the sign-in page and static files included.
  async headers() {
    return [{ source: '/:path*', headers: [NOINDEX] }]
  },
}

export default nextConfig
