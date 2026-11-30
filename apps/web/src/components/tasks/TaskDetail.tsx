'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { bff } from '@/lib/bff';
import { STATUS_LABELS } from '@/lib/format';
import type { Task } from '@/lib/types';
import { useOrgId, useSession } from '@/components/providers/SessionContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Badge, statusTone } from '@/components/ui/Badge';
import { QueryState } from '@/components/ui/QueryState';
import { ActivityFeed } from '@/components/data/ActivityFeed';
import { TaskEditor } from './TaskEditor';
import { Comments } from './Comments';
import { Attachments } from './Attachments';
import { CreateTaskForm } from './CreateTaskForm';

export function TaskDetail({ taskId }: { taskId: string }) {
  const orgId = useOrgId();
  const { role } = useSession();
  const q = useQuery({ queryKey: ['task', taskId], queryFn: () => bff<{ data: Task }>(`orgs/${orgId}/tasks/${taskId}`) });
  const task = q.data?.data;

  return (
    <QueryState isLoading={q.isLoading} error={q.error}>
      {task && (
        <>
          <PageHeader
            title={`${task.key} ${task.title}`}
            description={task.description || undefined}
            actions={
              <Link href={`/projects/${task.projectId}`} className="text-sm text-indigo-700 underline">
                Back to {task.projectName}
              </Link>
            }
          />
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Card title="Task">
                <TaskEditor key={task.id} task={task} />
              </Card>
              <Card title={`Comments (${task.commentCount ?? 0})`}>
                <Comments taskId={task.id} />
              </Card>
            </div>
            <div className="space-y-4">
              {!task.parentTaskId && (
                <Card title="Subtasks">
                  {task.subtasks?.length ? (
                    <ul className="mb-3 space-y-1 text-sm">
                      {task.subtasks.map((s) => (
                        <li key={s.id} className="flex items-center justify-between gap-2">
                          <Link href={`/tasks/${s.id}`} className="text-indigo-700 hover:underline">
                            {s.title}
                          </Link>
                          <Badge tone={statusTone[s.status]}>{STATUS_LABELS[s.status]}</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mb-3 text-sm text-slate-500">No subtasks.</p>
                  )}
                  {role !== 'auditor' && <CreateTaskForm projectId={task.projectId} parentTaskId={task.id} />}
                </Card>
              )}
              <Card title="Files">
                <Attachments taskId={task.id} />
              </Card>
              <Card title="History">
                <ActivityFeed filter={{ taskId: task.id }} />
              </Card>
            </div>
          </div>
        </>
      )}
    </QueryState>
  );
}
