'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createProjectSchema, PRIORITIES, type CreateProjectInput } from '@/lib/validation/project';
import { bff, newIdempotencyKey } from '@/lib/bff';
import { applyServerErrors } from '@/lib/form-errors';
import { useOrgId } from '@/components/providers/SessionContext';
import { Field, inputClassName } from '@/components/forms/Field';
import { FormAlert } from '@/components/forms/FormAlert';
import { SubmitButton } from '@/components/forms/SubmitButton';
import type { Project } from '@/lib/types';

const PRIORITY_LABELS: Record<(typeof PRIORITIES)[number], string> = { low: 'Low', medium: 'Medium', high: 'High' };

export function CreateProjectForm() {
  const orgId = useOrgId();
  const qc = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  // One key per attempt: a double-click or a retry after a timeout cannot create two projects.
  const idempotencyKey = useRef(newIdempotencyKey());
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CreateProjectInput>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: { name: '', description: '', priority: 'medium', dueDate: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: CreateProjectInput) =>
      bff<{ data: Project }>(`orgs/${orgId}/projects`, { method: 'POST', body: values, idempotencyKey: idempotencyKey.current }),
    onSuccess: () => {
      idempotencyKey.current = newIdempotencyKey();
      qc.invalidateQueries({ queryKey: ['projects'] });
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

  const created = mutation.data?.data;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormAlert message={serverError} />
      {created && (
        <p role="status" className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
          Project &ldquo;{created.name}&rdquo; was created.{' '}
          <Link href={`/projects/${created.id}`} className="font-medium underline">
            Open it
          </Link>
        </p>
      )}
      <Field id="name" label="Project name" error={errors.name?.message} required>
        {(a11y) => <input {...a11y} {...register('name')} type="text" className={inputClassName} />}
      </Field>
      <Field id="description" label="Description" hint="Up to 500 characters." error={errors.description?.message}>
        {(a11y) => <textarea {...a11y} {...register('description')} rows={4} className={inputClassName} />}
      </Field>
      <Field id="priority" label="Priority" error={errors.priority?.message} required>
        {(a11y) => (
          <select {...a11y} {...register('priority')} className={inputClassName}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="dueDate" label="Due date" error={errors.dueDate?.message}>
        {(a11y) => <input {...a11y} {...register('dueDate')} type="date" className={inputClassName} />}
      </Field>
      <SubmitButton pending={mutation.isPending} pendingLabel="Creating…">
        Create project
      </SubmitButton>
    </form>
  );
}
