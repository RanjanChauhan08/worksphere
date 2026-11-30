'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import { bff } from '@/lib/bff';
import { applyServerErrors } from '@/lib/form-errors';
import { ROLE_LABELS, type Role } from '@/lib/auth/roles';
import { formatDate } from '@/lib/format';
import { useMembers } from '@/hooks/useMembers';
import { useOrgId } from '@/components/providers/SessionContext';
import { Card } from '@/components/ui/Card';
import { QueryState } from '@/components/ui/QueryState';
import { Field, inputClassName } from '@/components/forms/Field';
import { FormAlert } from '@/components/forms/FormAlert';
import { SubmitButton } from '@/components/forms/SubmitButton';

const inviteSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  role: z.enum(['org_owner', 'project_manager', 'member', 'auditor']),
});
type InviteInput = z.infer<typeof inviteSchema>;

interface Invitation {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  token?: string;
}

export function MembersPanel() {
  const orgId = useOrgId();
  const qc = useQueryClient();
  const members = useMembers(orgId);
  const invitations = useQuery({
    queryKey: ['invitations', orgId],
    queryFn: () => bff<{ data: Invitation[] }>(`orgs/${orgId}/invitations`).then((r) => r.data),
  });
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors },
  } = useForm<InviteInput>({ resolver: zodResolver(inviteSchema), defaultValues: { email: '', role: 'member' } });
  const invite = useMutation({
    mutationFn: (v: InviteInput) => bff<{ data: Invitation }>(`orgs/${orgId}/invitations`, { method: 'POST', body: v }),
    onSuccess: (res) => {
      setLink(`${window.location.origin}/invite?token=${res.data.token}`);
      reset();
      qc.invalidateQueries({ queryKey: ['invitations'] });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => bff(`orgs/${orgId}/invitations/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invitations'] }),
  });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    setLink(null);
    try {
      await invite.mutateAsync(v);
    } catch (err) {
      setError(applyServerErrors(err, v, setFieldError));
    }
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Members">
        <QueryState isLoading={members.isLoading} error={members.error}>
          <ul className="divide-y divide-slate-100 text-sm">
            {members.data?.map((m) => (
              <li key={m.userId} className="flex justify-between gap-2 py-2">
                <span>
                  {m.name}
                  <span className="block text-xs text-slate-500">{m.email}</span>
                </span>
                <span className="text-slate-600">{ROLE_LABELS[m.role as Role] ?? m.role}</span>
              </li>
            ))}
          </ul>
        </QueryState>
      </Card>
      <div className="space-y-4">
        <Card title="Invite someone">
          <form onSubmit={onSubmit} noValidate className="space-y-3">
            <FormAlert message={error} />
            {link && (
              <div role="status" className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                Invitation created. Share this link (shown once): <code className="break-all">{link}</code>
              </div>
            )}
            <Field id="invite-email" label="Email" error={errors.email?.message} required>
              {(a11y) => <input {...a11y} {...register('email')} type="email" className={inputClassName} />}
            </Field>
            <Field id="invite-role" label="Role">
              {(a11y) => (
                <select {...a11y} {...register('role')} className={inputClassName}>
                  <option value="member">Team member</option>
                  <option value="project_manager">Project manager</option>
                  <option value="auditor">Auditor</option>
                  <option value="org_owner">Organization owner</option>
                </select>
              )}
            </Field>
            <SubmitButton pending={invite.isPending} pendingLabel="Inviting…" fullWidth={false}>
              Send invitation
            </SubmitButton>
          </form>
        </Card>
        <Card title="Open invitations">
          <QueryState isLoading={invitations.isLoading} error={invitations.error}>
            {invitations.data?.length ? (
              <ul className="space-y-2 text-sm">
                {invitations.data.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2">
                    <span>
                      {i.email} · {ROLE_LABELS[i.role]} · expires {formatDate(i.expiresAt)}
                    </span>
                    <button type="button" onClick={() => revoke.mutate(i.id)} className="rounded-md border px-2 py-1 text-xs">
                      Revoke
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No open invitations.</p>
            )}
          </QueryState>
        </Card>
      </div>
    </div>
  );
}
