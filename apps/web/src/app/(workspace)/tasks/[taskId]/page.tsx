import { notFound } from 'next/navigation';
import { TaskDetail } from '@/components/tasks/TaskDetail';

export const metadata = { title: 'Task · WorkSphere' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TaskPage({ params }: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await params;
  if (!UUID.test(taskId)) notFound();
  return <TaskDetail taskId={taskId} />;
}
