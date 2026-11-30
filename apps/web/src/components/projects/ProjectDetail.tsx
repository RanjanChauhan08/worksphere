'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { bff } from '@/lib/bff';
import { formatDate } from '@/lib/format';
import type { Project, TaskStatus } from '@/lib/types';
import { STATUS_LABELS } from '@/lib/format';
import { useOrgId, useSession } from '@/components/providers/SessionContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { QueryState } from '@/components/ui/QueryState';
import { TaskTable } from '@/components/tasks/TaskTable';
import { CreateTaskForm } from '@/components/tasks/CreateTaskForm';
import { ActivityFeed } from '@/components/data/ActivityFeed';
import { ProjectHealthCard } from '@/components/data/ProjectHealthCard';
import { inputClassName } from '@/components/forms/Field';

interface Milestone {
  id: string;
  name: string;
  dueDate: string | null;
  status: string;
  taskCount: number;
  doneCount: number;
}

export function ProjectDetail({ projectId }: { projectId: string }) {
  const orgId = useOrgId();
  const { role } = useSession();
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const project = useQuery({
    queryKey: ['projects', orgId, 'detail', projectId],
    queryFn: () => bff<{ data: Project }>(`orgs/${orgId}/projects/${projectId}`).then((r) => r.data),
  });
  const milestones = useQuery({
    queryKey: ['milestones', projectId],
    queryFn: () => bff<{ data: Milestone[] }>(`orgs/${orgId}/projects/${projectId}/milestones`).then((r) => r.data),
  });
  const canWrite = role !== 'auditor';
  const canSeeHealth = ['org_owner', 'project_manager', 'auditor'].includes(role);

  return (
    <QueryState isLoading={project.isLoading} error={project.error}>
      {project.data && (
        <>
          <PageHeader title={project.data.name} description={project.data.description || undefined} />
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Card title="Tasks">
                <div className="mb-3 flex items-center gap-2">
                  <label htmlFor="task-status-filter" className="text-sm font-medium">
                    Show
                  </label>
                  <select
                    id="task-status-filter"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus | '')}
                    className={`${inputClassName} w-auto`}
                  >
                    <option value="">All statuses</option>
                    {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
                <TaskTable filter={{ projectId, ...(status ? { status } : {}) }} emptyText="This project has no tasks yet." />
              </Card>
              {canWrite && (
                <Card title="Add a task">
                  <CreateTaskForm projectId={projectId} />
                </Card>
              )}
            </div>
            <div className="space-y-4">
              <Card title="Details">
                <dl className="grid grid-cols-2 gap-y-1 text-sm">
                  <dt className="text-slate-500">Status</dt>
                  <dd>{project.data.status.replace('_', ' ')}</dd>
                  <dt className="text-slate-500">Priority</dt>
                  <dd>{project.data.priority}</dd>
                  <dt className="text-slate-500">Due</dt>
                  <dd>{formatDate(project.data.dueDate)}</dd>
                </dl>
              </Card>
              {canSeeHealth && (
                <Card title="Health">
                  <ProjectHealthCard orgId={orgId} projectId={projectId} />
                </Card>
              )}
              <Card title="Milestones">
                <QueryState isLoading={milestones.isLoading} error={milestones.error}>
                  {milestones.data?.length ? (
                    <ul className="space-y-1 text-sm">
                      {milestones.data.map((m) => (
                        <li key={m.id} className="flex justify-between gap-2">
                          <span>{m.name}</span>
                          <span className="text-slate-500">
                            {m.doneCount}/{m.taskCount} · {formatDate(m.dueDate)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-500">No milestones.</p>
                  )}
                </QueryState>
              </Card>
              <Card title="Recent activity">
                <ActivityFeed filter={{ projectId }} />
              </Card>
            </div>
          </div>
        </>
      )}
    </QueryState>
  );
}
