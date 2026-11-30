import { PageHeader } from '@/components/layout/PageHeader';
import { ProjectsList } from '@/components/projects/ProjectsList';

export const metadata = { title: 'Projects · WorkSphere' };

export default function ProjectsPage() {
  return (
    <>
      <PageHeader title="Projects" description="All projects in your organization." />
      <ProjectsList />
    </>
  );
}
