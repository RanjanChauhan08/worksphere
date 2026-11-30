'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError, bff } from '@/lib/bff';
import { NEXT_STATUSES, PRIORITY_LABELS, STATUS_LABELS } from '@/lib/format';
import type { Priority, Task, TaskStatus } from '@/lib/types';
import { TASK_MANAGER_ROLES } from '@/lib/auth/roles';
import { useMembers } from '@/hooks/useMembers';
import { useOrgId, useSession } from '@/components/providers/SessionContext';
import { FormAlert } from '@/components/forms/FormAlert';
import { inputClassName } from '@/components/forms/Field';

type Draft = Pick<Task, 'title' | 'status' | 'priority' | 'assigneeId' | 'dueDate'>;

/**
 * Edits a task with optimistic concurrency. The version the user started from is sent with the change;
 * if someone else saved first, the API answers 409 and the user sees their change instead of losing it.
 */
export function TaskEditor({ task }: { task: Task }) {
  const orgId = useOrgId();
  const session = useSession();
  const qc = useQueryClient();
  const members = useMembers(orgId);
  // baseline = the server version the draft started from; its version is what we send.
  const [baseline, setBaseline] = useState<Task>(task);
  const [draft, setDraft] = useState<Draft>(task);
  const [conflict, setConflict] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const fields = ['title', 'status', 'priority', 'assigneeId', 'dueDate'] as const;
  const changes = Object.fromEntries(fields.filter((k) => draft[k] !== baseline[k]).map((k) => [k, draft[k]])) as Partial<Draft>;
  const dirty = Object.keys(changes).length > 0;

  // A newer version arrived (live update or refetch) and this user has no unsaved edits: show it.
  useEffect(() => {
    if (task.version > baseline.version && !dirty && !conflict) {
      setBaseline(task);
      setDraft(task);
    }
  }, [task, baseline.version, dirty, conflict]);

  const canEdit =
    session.role !== 'auditor' &&
    (TASK_MANAGER_ROLES.includes(session.role) || task.assigneeId === session.userId || task.createdBy === session.userId);
  const canAssignOthers = TASK_MANAGER_ROLES.includes(session.role);

  const save = useMutation({
    mutationFn: (changes: Partial<Draft>) =>
      bff<{ data: Task }>(`orgs/${orgId}/tasks/${task.id}`, {
        method: 'PATCH',
        body: { version: baseline.version, ...changes },
        ifMatch: baseline.version,
      }),
    onSuccess: (res) => {
      setBaseline(res.data);
      setDraft(res.data);
      setSaved(true);
      qc.setQueryData(['task', task.id], (old: { data: Task } | undefined) => (old ? { data: { ...old.data, ...res.data } } : old));
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['activity'] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') setConflict(err.details?.current as Task);
      else setError(err instanceof ApiError ? err.message : 'Could not save. Please try again.');
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (!dirty) return setError('Nothing has changed.');
    save.mutate(changes);
  }

  function useTheirs() {
    if (!conflict) return;
    setBaseline(conflict);
    setDraft(conflict);
    setConflict(null);
    qc.invalidateQueries({ queryKey: ['task', task.id] });
  }

  function keepMine() {
    if (!conflict) return;
    // Re-apply only the fields this user actually changed, on top of the other person's version.
    // Fields they did not touch keep the other person's values, so nothing is silently undone.
    setBaseline(conflict);
    setDraft({ ...conflict, ...changes });
    setConflict(null);
  }

  const statusOptions: TaskStatus[] = [baseline.status, ...NEXT_STATUSES[baseline.status]];
  const assignable = (members.data ?? []).filter((m) => m.role !== 'auditor' && (canAssignOthers || m.userId === session.userId));

  return (
    <form onSubmit={submit} className="space-y-3" aria-label="Edit task">
      {conflict && (
        <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Someone else changed this task while you were editing.</p>
          <p className="mt-1">
            Their version: “{conflict.title}”, {STATUS_LABELS[conflict.status]}, {PRIORITY_LABELS[conflict.priority]},{' '}
            {conflict.assigneeName ?? 'unassigned'}.
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={useTheirs} className="rounded-md bg-amber-600 px-3 py-1 text-white">
              Use their version
            </button>
            <button type="button" onClick={keepMine} className="rounded-md border border-amber-600 px-3 py-1">
              Keep my changes and save again
            </button>
          </div>
        </div>
      )}
      <FormAlert message={error} />
      {saved && !save.isPending && (
        <p role="status" className="text-sm text-green-700">
          Saved.
        </p>
      )}
      <div>
        <label htmlFor="edit-title" className="block text-sm font-medium">
          Title
        </label>
        <input
          id="edit-title"
          value={draft.title}
          disabled={!canEdit}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          className={inputClassName}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="edit-status" className="block text-sm font-medium">
            Status
          </label>
          <select
            id="edit-status"
            value={draft.status}
            disabled={!canEdit}
            onChange={(e) => setDraft({ ...draft, status: e.target.value as TaskStatus })}
            className={inputClassName}
          >
            {statusOptions.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-priority" className="block text-sm font-medium">
            Priority
          </label>
          <select
            id="edit-priority"
            value={draft.priority}
            disabled={!canEdit}
            onChange={(e) => setDraft({ ...draft, priority: e.target.value as Priority })}
            className={inputClassName}
          >
            {(Object.keys(PRIORITY_LABELS) as Priority[]).map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-assignee" className="block text-sm font-medium">
            Assignee
          </label>
          <select
            id="edit-assignee"
            value={draft.assigneeId ?? ''}
            disabled={!canEdit}
            onChange={(e) => setDraft({ ...draft, assigneeId: e.target.value || null })}
            className={inputClassName}
          >
            <option value="">Unassigned</option>
            {task.assigneeId && !assignable.some((m) => m.userId === task.assigneeId) && (
              <option value={task.assigneeId}>{task.assigneeName}</option>
            )}
            {assignable.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-due" className="block text-sm font-medium">
            Due date
          </label>
          <input
            id="edit-due"
            type="date"
            value={draft.dueDate ?? ''}
            disabled={!canEdit}
            onChange={(e) => setDraft({ ...draft, dueDate: e.target.value || null })}
            className={inputClassName}
          />
        </div>
      </div>
      {canEdit ? (
        <button
          type="submit"
          disabled={save.isPending || Boolean(conflict)}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {save.isPending ? 'Saving…' : 'Save changes'}
        </button>
      ) : (
        <p className="text-sm text-slate-500">You can view this task but not edit it.</p>
      )}
    </form>
  );
}
