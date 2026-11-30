'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { bff, newIdempotencyKey } from '@/lib/bff';
import { applyServerErrors } from '@/lib/form-errors';
import { formatDateTime } from '@/lib/format';
import { commentSchema, type CommentInput } from '@/lib/validation/task';
import { useOrgId, useSession } from '@/components/providers/SessionContext';
import { Field, inputClassName } from '@/components/forms/Field';
import { FormAlert } from '@/components/forms/FormAlert';
import { SubmitButton } from '@/components/forms/SubmitButton';
import { QueryState } from '@/components/ui/QueryState';

interface Comment {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
}

export function Comments({ taskId }: { taskId: string }) {
  const orgId = useOrgId();
  const { role } = useSession();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const comments = useQuery({
    queryKey: ['task', taskId, 'comments'],
    queryFn: () => bff<{ data: Comment[] }>(`orgs/${orgId}/tasks/${taskId}/comments`).then((r) => r.data),
  });
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors },
  } = useForm<CommentInput>({ resolver: zodResolver(commentSchema), defaultValues: { body: '' } });
  const add = useMutation({
    mutationFn: (v: CommentInput) =>
      bff(`orgs/${orgId}/tasks/${taskId}/comments`, { method: 'POST', body: v, idempotencyKey: newIdempotencyKey() }),
    onSuccess: () => {
      reset();
      qc.invalidateQueries({ queryKey: ['task', taskId] });
    },
  });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await add.mutateAsync(v);
    } catch (err) {
      setError(applyServerErrors(err, v, setFieldError));
    }
  });

  return (
    <div className="space-y-4">
      <QueryState isLoading={comments.isLoading} error={comments.error}>
        {comments.data?.length ? (
          <ul className="space-y-3">
            {comments.data.map((c) => (
              <li key={c.id} className="rounded-md bg-slate-50 p-3 text-sm">
                <p className="text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{c.authorName}</span> · {formatDateTime(c.createdAt)}
                  {c.editedAt && ' · edited'}
                </p>
                <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No comments yet.</p>
        )}
      </QueryState>
      {role !== 'auditor' && (
        <form onSubmit={onSubmit} noValidate className="space-y-2">
          <FormAlert message={error} />
          <Field id="comment-body" label="Add a comment" error={errors.body?.message}>
            {(a11y) => <textarea {...a11y} {...register('body')} rows={3} className={inputClassName} />}
          </Field>
          <SubmitButton pending={add.isPending} pendingLabel="Posting…" fullWidth={false}>
            Post comment
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
