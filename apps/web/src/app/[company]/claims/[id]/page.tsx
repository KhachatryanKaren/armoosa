import { ClaimBatchPage } from '@/features/claims/claim-batch-page';

export default async function Page({ params }: PageProps<'/[company]/claims/[id]'>) {
  const { id } = await params;
  return <ClaimBatchPage id={id} />;
}
