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
          {
            key: 'Content-Security-Policy',
            // A script that gets into a page cannot send its forms or links to another site.
            value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'",
          },
          // Browsers ignore it on addresses without https.
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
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
  // The screens of the driver app are written once, for phones and for this website.
  transpilePackages: ['@armoosa/mobile'],
  turbopack: {
    resolveAlias: { 'react-native': './node_modules/react-native-web' },
    resolveExtensions: [
      '.web.tsx',
      '.web.ts',
      '.web.js',
      '.tsx',
      '.ts',
      '.jsx',
      '.js',
      '.mjs',
      '.json',
    ],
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
