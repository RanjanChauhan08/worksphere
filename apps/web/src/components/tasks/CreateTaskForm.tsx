'use client';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { bff, newIdempotencyKey } from '@/lib/bff';
import { applyServerErrors } from '@/lib/form-errors';
import { createTaskSchema, type CreateTaskInput } from '@/lib/validation/task';
import { TASK_MANAGER_ROLES } from '@/lib/auth/roles';
import { useMembers } from '@/hooks/useMembers';
import { useSession, useOrgId } from '@/components/providers/SessionContext';
import { Field, inputClassName } from '@/components/forms/Field';
import { FormAlert } from '@/components/forms/FormAlert';
import { SubmitButton } from '@/components/forms/SubmitButton';
import type { Task } from '@/lib/types';

export function CreateTaskForm({ projectId, parentTaskId }: { projectId: string; parentTaskId?: string }) {
  const orgId = useOrgId();
  const session = useSession();
  const qc = useQueryClient();
  const members = useMembers(orgId);
  const canAssignOthers = TASK_MANAGER_ROLES.includes(session.role);
  const key = useRef(newIdempotencyKey());
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CreateTaskInput>({
    resolver: zodResolver(createTaskSchema),
    defaultValues: { title: '', description: '', priority: 'medium', assigneeId: '', dueDate: '' },
  });
  const mutation = useMutation({
    mutationFn: (v: CreateTaskInput) =>
      bff<{ data: Task }>(`orgs/${orgId}/projects/${projectId}/tasks`, {
        method: 'POST',
        idempotencyKey: key.current,
        body: { ...v, assigneeId: v.assigneeId || null, dueDate: v.dueDate || null, parentTaskId: parentTaskId ?? null },
      }),
    onSuccess: () => {
      key.current = newIdempotencyKey();
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['projects'] });
      if (parentTaskId) qc.invalidateQueries({ queryKey: ['task', parentTaskId] });
      reset();
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await mutation.mutateAsync(values);
    } catch (err) {
      setServerError(applyServerErrors(err, values, setError));
    }
  });

  const assignable = (members.data ?? []).filter((m) => m.role !== 'auditor' && (canAssignOthers || m.userId === session.userId));
  const prefix = parentTaskId ? 'sub' : 'task';
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <FormAlert message={serverError} />
      {mutation.isSuccess && (
        <p role="status" className="text-sm text-green-700">
          {mutation.data.data.key} created.
        </p>
      )}
      <Field id={`${prefix}-title`} label={parentTaskId ? 'Subtask title' : 'Title'} error={errors.title?.message} required>
        {(a11y) => <input {...a11y} {...register('title')} className={inputClassName} />}
      </Field>
      {!parentTaskId && (
        <Field id={`${prefix}-description`} label="Description" error={errors.description?.message}>
          {(a11y) => <textarea {...a11y} {...register('description')} rows={2} className={inputClassName} />}
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id={`${prefix}-priority`} label={parentTaskId ? 'Subtask priority' : 'Priority'}>
          {(a11y) => (
            <select {...a11y} {...register('priority')} className={inputClassName}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          )}
        </Field>
        <Field id={`${prefix}-assignee`} label={parentTaskId ? 'Subtask assignee' : 'Assignee'} error={errors.assigneeId?.message}>
          {(a11y) => (
            <select {...a11y} {...register('assigneeId')} className={inputClassName}>
              <option value="">Unassigned</option>
              {assignable.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id={`${prefix}-due`} label={parentTaskId ? 'Subtask due date' : 'Due date'} error={errors.dueDate?.message}>
          {(a11y) => <input {...a11y} {...register('dueDate')} type="date" className={inputClassName} />}
        </Field>
      </div>
      <SubmitButton pending={mutation.isPending} pendingLabel="Adding…" fullWidth={false}>
        {parentTaskId ? 'Add subtask' : 'Add task'}
      </SubmitButton>
    </form>
  );
}
