import { InvoicePage } from '@/features/invoices/invoice-page';

export default async function Page({ params }: PageProps<'/[company]/invoices/[id]'>) {
  const { id } = await params;
  return <InvoicePage id={id} />;
}
