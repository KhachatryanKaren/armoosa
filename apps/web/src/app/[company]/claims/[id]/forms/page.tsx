import { ClaimFormsPage } from '@/features/claims/claim-forms-page';

export default async function Page({ params }: PageProps<'/[company]/claims/[id]/forms'>) {
  const { id } = await params;
  return <ClaimFormsPage id={id} />;
}
