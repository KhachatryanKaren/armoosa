import { loadRootEnv } from '@armoosa/config/load-root-env';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { BROWSER_API_PATH, serverApiUrl } from './src/lib/api-url';

loadRootEnv();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The bottom left corner belongs to the account buttons.
  devIndicators: { position: 'bottom-right' },
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          // Other sites cannot put this app in a frame and trick people into clicking.
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]),
  // The browser calls the web app's own address, so login cookies stay on one site.
  rewrites: () =>
    Promise.resolve([
      { source: `${BROWSER_API_PATH}/:path*`, destination: `${serverApiUrl()}/:path*` },
    ]),
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

export default withNextIntl(nextConfig);
