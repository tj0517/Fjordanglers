import type { NextConfig } from 'next'
import { NOINDEX } from './src/lib/noindex'

const nextConfig: NextConfig = {
  // The shared data layer is a workspace package of plain TypeScript, compiled with the app.
  transpilePackages: ['@fa/db'],
  poweredByHeader: false,
  // The panel is never indexed: every response, the sign-in page and static files included.
  async headers() {
    return [{ source: '/:path*', headers: [NOINDEX] }]
  },
}

export default nextConfig
