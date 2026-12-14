import { loadRootEnv } from '@armoosa/config/load-root-env';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

loadRootEnv();

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
