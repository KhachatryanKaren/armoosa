import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LandingPage } from '@/features/landing/landing-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return {
    title: t('landing.metaTitle', { name: t('app.title') }),
    description: t('landing.metaText'),
  };
}

export default function FrontPage() {
  return <LandingPage />;
}
