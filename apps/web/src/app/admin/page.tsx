import { PageHeader } from '@/components/layout/PageHeader';
import { OrganizationsAdmin } from '@/components/data/OrganizationsAdmin';

export const metadata = { title: 'Organizations · WorkSphere' };

export default function AdminPage() {
  return (
    <>
      <PageHeader
        title="Organizations"
        description="Every tenant on the platform. Platform administrators manage tenants but cannot see their work data."
      />
      <OrganizationsAdmin />
    </>
  );
}
