import { CompanyShell } from '@/features/shell/company-shell';

export default async function CompanyLayout({ params, children }: LayoutProps<'/[company]'>) {
  const { company } = await params;
  return <CompanyShell slug={company}>{children}</CompanyShell>;
}
