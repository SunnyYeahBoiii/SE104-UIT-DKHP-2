import type { NextConfig } from 'next'

const apiOrigin =
  process.env.API_ORIGIN ??
  (process.env.NODE_ENV === 'production' ? 'http://127.0.0.1:3411' : 'http://127.0.0.1:3001')

const nextConfig: NextConfig = {
  // Self-contained server bundle for the production Docker image (ADR-0012, ADR-0015).
  output: 'standalone',
  allowedDevOrigins: ['127.0.0.1'],
  // Same-origin API: nginx does this in production (ADR-0012); Next does it in local dev.
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiOrigin}/api/:path*`,
      },
    ]
  },
}

export default nextConfig
