'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRef, useState } from 'react';
import { bff, newIdempotencyKey, type Paged } from '@/lib/bff';
import { applyServerErrors } from '@/lib/form-errors';
import { formatDate } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { QueryState } from '@/components/ui/QueryState';
import { Field, inputClassName } from '@/components/forms/Field';
import { FormAlert } from '@/components/forms/FormAlert';
import { SubmitButton } from '@/components/forms/SubmitButton';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, digits and single hyphens.'),
  taskKey: z
    .string()
    .trim()
    .regex(/^[A-Z]{2,6}$/, 'Use 2–6 capital letters, e.g. ACME.'),
  ownerEmail: z.string().trim().email('Enter a valid email address.'),
});
type Input = z.infer<typeof schema>;

interface Org {
  id: string;
  name: string;
  slug: string;
  taskKey: string;
  memberCount: number;
  projectCount: number;
  created_at: string;
}

export function OrganizationsAdmin() {
  const qc = useQueryClient();
  const key = useRef(newIdempotencyKey());
  const [error, setError] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const orgs = useQuery({ queryKey: ['admin', 'orgs'], queryFn: () => bff<Paged<Org>>('admin/organizations?limit=100') });
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors },
  } = useForm<Input>({ resolver: zodResolver(schema), defaultValues: { name: '', slug: '', taskKey: '', ownerEmail: '' } });
  const create = useMutation({
    mutationFn: (v: Input) =>
      bff<{ data: { ownerInvitation: { token: string } } }>('admin/organizations', {
        method: 'POST',
        body: v,
        idempotencyKey: key.current,
      }),
    onSuccess: (res) => {
      key.current = newIdempotencyKey();
      setInviteLink(`${window.location.origin}/invite?token=${res.data.ownerInvitation.token}`);
      reset();
      qc.invalidateQueries({ queryKey: ['admin', 'orgs'] });
    },
  });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    setInviteLink(null);
    try {
      await create.mutateAsync(v);
    } catch (err) {
      setError(applyServerErrors(err, v, setFieldError));
    }
  });

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <QueryState isLoading={orgs.isLoading} error={orgs.error}>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Organizations</caption>
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Organization
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Key
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Members
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Projects
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgs.data?.data.map((o) => (
                  <tr key={o.id}>
                    <td className="px-3 py-2">
                      {o.name}
                      <div className="text-xs text-slate-500">{o.slug}</div>
                    </td>
                    <td className="px-3 py-2">{o.taskKey}</td>
                    <td className="px-3 py-2">{o.memberCount}</td>
                    <td className="px-3 py-2">{o.projectCount}</td>
                    <td className="px-3 py-2">{formatDate(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </QueryState>
      </div>
      <Card title="New organization">
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <FormAlert message={error} />
          {inviteLink && (
            <div role="status" className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
              Created. Owner invitation link (shown once): <code className="break-all">{inviteLink}</code>
            </div>
          )}
          <Field id="org-name" label="Name" error={errors.name?.message} required>
            {(a) => <input {...a} {...register('name')} className={inputClassName} />}
          </Field>
          <Field id="org-slug" label="URL name" hint="For example acme-corp" error={errors.slug?.message} required>
            {(a) => <input {...a} {...register('slug')} className={inputClassName} />}
          </Field>
          <Field id="org-key" label="Task key" hint="Prefix for task numbers, e.g. ACME-12" error={errors.taskKey?.message} required>
            {(a) => <input {...a} {...register('taskKey')} className={inputClassName} />}
          </Field>
          <Field id="org-owner" label="Owner email" error={errors.ownerEmail?.message} required>
            {(a) => <input {...a} {...register('ownerEmail')} type="email" className={inputClassName} />}
          </Field>
          <SubmitButton pending={create.isPending} pendingLabel="Creating…">
            Create organization
          </SubmitButton>
        </form>
      </Card>
    </div>
  );
}
