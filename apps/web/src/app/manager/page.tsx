import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { ProjectsList } from '@/components/projects/ProjectsList';
import { Card } from '@/components/ui/Card';
import { WorkloadCard } from '@/components/data/WorkloadCard';

export const metadata = { title: 'Project overview · WorkSphere' };

export default function ManagerOverviewPage() {
  return (
    <>
      <PageHeader
        title="Project overview"
        description="Projects, milestones and delivery status you manage."
        actions={
          <Link href="/manager/projects/new" className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white">
            New project
          </Link>
        }
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <ProjectsList />
        </div>
        <Card title="Team workload">
          <WorkloadCard />
        </Card>
      </div>
    </>
  );
}
