import { notFound } from 'next/navigation';
import { ProjectDetail } from '@/components/projects/ProjectDetail';

export const metadata = { title: 'Project · WorkSphere' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!UUID.test(projectId)) notFound();
  return <ProjectDetail projectId={projectId} />;
}
