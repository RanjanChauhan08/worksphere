import { PageHeader } from '@/components/layout/PageHeader';
import { FailedJobs } from '@/components/data/FailedJobs';

export const metadata = { title: 'Failed jobs · WorkSphere' };

export default function FailedJobsPage() {
  return (
    <>
      <PageHeader
        title="Failed jobs"
        description="Background jobs that used all their retries. Retrying is safe: every job is idempotent."
      />
      <FailedJobs />
    </>
  );
}
