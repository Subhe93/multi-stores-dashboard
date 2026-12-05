import path from 'node:path';
import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';
import {
  cspContextFrom,
  cspHeaders,
  dashboardCspDirectives,
  storefrontFrameSources,
} from './src/lib/csp';
import { platformHostsFrom } from './src/lib/platformHosts';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// @multi-stores/core is a file: dependency linked from the sibling repo
// multi-stores-shared/packages/core (M5.3). Turbopack only reads files inside
// its root, so the root (and the output tracing root, which must match) is
// the parent folder that holds all four repos, here and on the server.
const workspaceRoot = path.join(__dirname, '..');

// Baseline security headers (see multi-stores-api/docs/OPERATIONS.md,
// "Security headers"). The dashboard frames the storefront's builder preview
// and sandboxed mail previews; nothing frames the dashboard itself, so
// X-Frame-Options: DENY is safe.
//
// Content-Security-Policy (security audit M6): Report-Only until
// CSP_ENFORCE=1, see src/lib/csp.ts and
// plans/security-hardening/CSP-ROLLOUT.md. Built at build time from env.
const cspContext = cspContextFrom(process.env);
const cspHeaderList = cspHeaders(
  cspContext,
  dashboardCspDirectives(cspContext, {
    frameSources: storefrontFrameSources(
      process.env.NEXT_PUBLIC_WEB_URL,
      platformHostsFrom(process.env.NEXT_PUBLIC_PLATFORM_HOSTS, process.env.NEXT_PUBLIC_WEB_URL),
    ),
  }),
);

const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  ...cspHeaderList,
];

// Thumbnails of the media library dialog (M179, src/components/media/MediaThumb.tsx).
// The optimizer is unauthenticated, so it is kept narrow: the API host's
// /uploads/** only, one tile size (256) plus its 2x (640), one quality, WebP.
// Same default as src/lib/api.ts, and the same anchored strip of the /api suffix.
const apiOrigin = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api').replace(/\/api\/?$/, '');

function uploadsRemotePatterns(origin: string): NonNullable<NonNullable<NextConfig['images']>['remotePatterns']> {
  try {
    const url = new URL(origin);
    return [
      {
        protocol: url.protocol === 'http:' ? 'http' : 'https',
        hostname: url.hostname,
        port: url.port,
        pathname: '/uploads/**',
      },
    ];
  } catch {
    // No usable API origin: no remote image is optimized (tiles show the full file).
    return [];
  }
}

const nextConfig: NextConfig = {
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  poweredByHeader: false,
  images: {
    remotePatterns: uploadsRemotePatterns(apiOrigin),
    imageSizes: [256],
    deviceSizes: [640],
    qualities: [70],
    formats: ['image/webp'],
    // 30 days. Upload URLs are immutable; a shorter life only bounds the disk cache.
    minimumCacheTTL: 2592000,
    // The optimizer refuses upstreams on private / loopback IPs (SSRF guard).
    // In development the API serves uploads from localhost, so allow it there only.
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== 'production',
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default withNextIntl(nextConfig);
