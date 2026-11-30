'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, bff } from '@/lib/bff';
import { useMembers } from '@/hooks/useMembers';
import { useOrgId } from '@/components/providers/SessionContext';
import { Card } from '@/components/ui/Card';
import { QueryState } from '@/components/ui/QueryState';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormAlert } from '@/components/forms/FormAlert';
import { inputClassName } from '@/components/forms/Field';

interface Team {
  id: string;
  name: string;
  members: { userId: string; name: string }[];
}

export function TeamsPanel() {
  const orgId = useOrgId();
  const qc = useQueryClient();
  const members = useMembers(orgId);
  const teams = useQuery({ queryKey: ['teams', orgId], queryFn: () => bff<{ data: Team[] }>(`orgs/${orgId}/teams`).then((r) => r.data) });
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const onError = (err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.');
  const create = useMutation({
    mutationFn: () => bff(`orgs/${orgId}/teams`, { method: 'POST', body: { name } }),
    onSuccess: () => {
      setName('');
      qc.invalidateQueries({ queryKey: ['teams'] });
    },
    onError,
  });
  const addMember = useMutation({
    mutationFn: ({ teamId, userId }: { teamId: string; userId: string }) =>
      bff(`orgs/${orgId}/teams/${teamId}/members`, { method: 'POST', body: { userId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['teams'] }),
    onError,
  });

  return (
    <div className="space-y-4">
      <Card title="Create a team">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            if (name.trim().length < 2) return setError('Team name must be at least 2 characters.');
            create.mutate();
          }}
        >
          <div className="grow">
            <label htmlFor="team-name" className="block text-sm font-medium">
              Team name
            </label>
            <input id="team-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClassName} />
          </div>
          <button type="submit" disabled={create.isPending} className="rounded-md bg-indigo-600 px-4 py-2 text-sm text-white">
            Create
          </button>
        </form>
        <div className="mt-2">
          <FormAlert message={error} />
        </div>
      </Card>
      <QueryState isLoading={teams.isLoading} error={teams.error}>
        {!teams.data?.length ? (
          <EmptyState title="No teams yet" description="Create a team to group members." />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {teams.data.map((t) => (
              <li key={t.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="font-medium">{t.name}</h3>
                <p className="mt-1 text-sm text-slate-600">{t.members.map((m) => m.name).join(', ') || 'No members yet'}</p>
                <label htmlFor={`add-${t.id}`} className="mt-3 block text-sm font-medium">
                  Add member
                </label>
                <select
                  id={`add-${t.id}`}
                  value=""
                  onChange={(e) => e.target.value && addMember.mutate({ teamId: t.id, userId: e.target.value })}
                  className={inputClassName}
                >
                  <option value="">Choose…</option>
                  {members.data
                    ?.filter((m) => !t.members.some((tm) => tm.userId === m.userId))
                    .map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </div>
  );
}
