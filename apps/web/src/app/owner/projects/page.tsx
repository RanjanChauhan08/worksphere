import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { ProjectsList } from '@/components/projects/ProjectsList';

export const metadata = { title: 'Projects · WorkSphere' };

export default function OwnerProjectsPage() {
  return (
    <>
      <PageHeader
        title="Projects"
        actions={
          <Link href="/owner/projects/new" className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white">
            New project
          </Link>
        }
      />
      <ProjectsList />
    </>
  );
}
