import { notFound } from 'next/navigation';
import { RecordsPage } from '@/features/records/records-page';
import { isSection } from '@/features/records/sections';

export default async function SectionPage({ params }: PageProps<'/[company]/[section]'>) {
  const { section } = await params;
  if (!isSection(section)) {
    notFound();
  }
  return <RecordsPage key={section} section={section} />;
}
