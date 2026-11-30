import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { WorkloadCard } from '@/components/data/WorkloadCard';
import { ActivityFeed } from '@/components/data/ActivityFeed';

export const metadata = { title: 'Organization overview · WorkSphere' };

export default function OwnerOverviewPage() {
  return (
    <>
      <PageHeader title="Organization overview" description="Teams, projects and members in your organization." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Workload">
          <WorkloadCard />
        </Card>
        <Card title="Recent activity">
          <ActivityFeed filter={{}} />
        </Card>
      </div>
    </>
  );
}
