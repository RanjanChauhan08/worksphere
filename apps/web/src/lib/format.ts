import type { Priority, TaskStatus } from './types';

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  in_review: 'In review',
  done: 'Done',
};
export const PRIORITY_LABELS: Record<Priority, string> = { low: 'Low', medium: 'Medium', high: 'High' };
/** Mirrors the API's state machine so the UI only offers moves the server will accept. */
export const NEXT_STATUSES: Record<TaskStatus, TaskStatus[]> = {
  todo: ['in_progress', 'done'],
  in_progress: ['todo', 'in_review', 'done'],
  in_review: ['in_progress', 'done'],
  done: ['in_progress'],
};

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function isOverdue(dueDate: string | null, status: TaskStatus): boolean {
  if (!dueDate || status === 'done') return false;
  return dueDate < new Date().toISOString().slice(0, 10);
}

export function describeActivity(type: string, p: Record<string, unknown>): string {
  const label = [p.key, p.title].filter(Boolean).join(' ');
  switch (type) {
    case 'task.created':
      return `created ${label}`;
    case 'task.status_changed':
      return `moved ${label} from ${STATUS_LABELS[p.from as TaskStatus] ?? p.from} to ${STATUS_LABELS[p.to as TaskStatus] ?? p.to}`;
    case 'task.assigned':
      return `changed the assignee of ${label}`;
    case 'task.updated':
      return `edited ${label}`;
    case 'task.deleted':
      return `deleted ${label}`;
    case 'comment.created':
      return `commented on ${p.title}`;
    case 'attachment.added':
      return `attached ${p.fileName}`;
    case 'project.created':
      return `created project ${p.name}`;
    case 'project.updated':
      return 'updated the project';
    case 'milestone.created':
      return `added milestone ${p.name}`;
    case 'member.joined':
      return 'joined the organization';
    case 'integration.github.commit_linked':
      return `linked commit ${p.commit} to ${p.key}`;
    default:
      return type.replace(/[._]/g, ' ');
  }
}
