import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { Public_Sans } from 'next/font/google';
import { DISPLAY_SCRIPT } from '@/lib/display-script';
import './globals.css';
import { Providers } from './providers';

const publicSans = Public_Sans({ subsets: ['latin'], variable: '--font-public-sans' });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('app');
  return { title: t('title'), description: t('description') };
}

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    // The script below sets the theme and the text size before React starts, so they may differ.
    <html lang={await getLocale()} className={publicSans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: DISPLAY_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
