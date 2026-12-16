'use client';

import { BrokenPage } from '@/components/broken-page';

export default function PageError({ error }: { error: unknown }) {
  return <BrokenPage error={error} />;
}
