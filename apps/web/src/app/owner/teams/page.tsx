import { PageHeader } from '@/components/layout/PageHeader';
import { TeamsPanel } from '@/components/data/TeamsPanel';

export const metadata = { title: 'Teams · WorkSphere' };

export default function TeamsPage() {
  return (
    <>
      <PageHeader title="Teams" description="Group members into teams." />
      <TeamsPanel />
    </>
  );
}
