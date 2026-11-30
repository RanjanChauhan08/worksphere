import { PageHeader } from '@/components/layout/PageHeader';
import { TaskTable } from '@/components/tasks/TaskTable';

export const metadata = { title: 'My work · WorkSphere' };

export default function MemberOverviewPage() {
  return (
    <>
      <PageHeader title="My work" description="Tasks assigned to you across projects." />
      <TaskTable filter={{ assigneeId: 'me' }} emptyText="Nothing is assigned to you right now." />
    </>
  );
}
