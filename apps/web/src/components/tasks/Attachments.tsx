'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ApiError, bff } from '@/lib/bff';
import { useOrgId, useSession } from '@/components/providers/SessionContext';
import { FormAlert } from '@/components/forms/FormAlert';
import { QueryState } from '@/components/ui/QueryState';

interface Attachment {
  id: string;
  fileName: string;
  sizeBytes: number;
  uploadedByName: string;
}

const MAX_BYTES = 10 * 1024 * 1024;

export function Attachments({ taskId }: { taskId: string }) {
  const orgId = useOrgId();
  const { role } = useSession();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['task', taskId, 'attachments'],
    queryFn: () => bff<{ data: Attachment[] }>(`orgs/${orgId}/tasks/${taskId}/attachments`).then((r) => r.data),
  });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return bff(`orgs/${orgId}/tasks/${taskId}/attachments`, { method: 'POST', body: form });
    },
    onSuccess: () => {
      if (input.current) input.current.value = '';
      qc.invalidateQueries({ queryKey: ['task', taskId] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Upload failed.'),
  });

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_BYTES) return setError('Files must be 10 MB or smaller.');
    upload.mutate(file);
  }

  return (
    <div className="space-y-3">
      <FormAlert message={error} />
      <QueryState isLoading={list.isLoading} error={list.error}>
        {list.data?.length ? (
          <ul className="space-y-1 text-sm">
            {list.data.map((a) => (
              <li key={a.id}>
                <a href={`/api/bff/orgs/${orgId}/attachments/${a.id}/download`} className="text-indigo-700 underline">
                  {a.fileName}
                </a>{' '}
                <span className="text-slate-500">
                  ({Math.ceil(a.sizeBytes / 1024)} KB, {a.uploadedByName})
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No files.</p>
        )}
      </QueryState>
      {role !== 'auditor' && (
        <div>
          <label htmlFor="attachment-file" className="block text-sm font-medium">
            Attach a file
          </label>
          <input
            ref={input}
            id="attachment-file"
            type="file"
            onChange={onChange}
            disabled={upload.isPending}
            aria-describedby="attachment-hint"
            className="mt-1 text-sm"
          />
          <p id="attachment-hint" className="text-xs text-slate-500">
            PDF, images, text, CSV, Office files or ZIP. Up to 10 MB.
          </p>
          {upload.isPending && (
            <p role="status" className="text-sm">
              Uploading…
            </p>
          )}
        </div>
      )}
    </div>
  );
}
