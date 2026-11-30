import type { ReactNode } from 'react';

const TONES = {
  gray: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-50 text-blue-700',
  amber: 'bg-amber-50 text-amber-800',
  green: 'bg-green-50 text-green-800',
  red: 'bg-red-50 text-red-700',
  indigo: 'bg-indigo-50 text-indigo-700',
};

export function Badge({ tone = 'gray', children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

export const statusTone = { todo: 'gray', in_progress: 'blue', in_review: 'amber', done: 'green' } as const;
export const priorityTone = { low: 'gray', medium: 'indigo', high: 'red' } as const;
