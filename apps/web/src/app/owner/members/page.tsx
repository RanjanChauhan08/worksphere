import { PageHeader } from '@/components/layout/PageHeader';
import { MembersPanel } from '@/components/data/MembersPanel';

export const metadata = { title: 'Members · WorkSphere' };

export default function MembersPage() {
  return (
    <>
      <PageHeader title="Members" description="People in your organization and open invitations." />
      <MembersPanel />
    </>
  );
}
