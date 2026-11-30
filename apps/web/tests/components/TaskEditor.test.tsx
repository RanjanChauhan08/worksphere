import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TaskEditor } from '@/components/tasks/TaskEditor';
import type { Task } from '@/lib/types';
import { ORG_ID, renderWithProviders, routeFetch } from '../utils';

const task: Task = {
  id: 't1',
  key: 'ACME-7',
  number: 7,
  projectId: 'p1',
  projectName: 'Site',
  milestoneId: null,
  parentTaskId: null,
  title: 'Write copy',
  description: '',
  status: 'in_progress',
  priority: 'medium',
  assigneeId: 'user-1',
  assigneeName: 'Priya Manager',
  dueDate: null,
  completedAt: null,
  createdBy: 'user-1',
  createdAt: '',
  updatedAt: '',
  version: 3,
};
const members = {
  status: 200,
  body: { data: [{ userId: 'user-1', name: 'Priya Manager', email: 'pm@acme.test', role: 'project_manager' }] },
};

beforeEach(() => vi.unstubAllGlobals());

describe('TaskEditor', () => {
  it('offers only status moves the server allows', async () => {
    vi.stubGlobal('fetch', routeFetch({ [`GET /api/bff/orgs/${ORG_ID}/members`]: () => members }));
    renderWithProviders(<TaskEditor task={task} />);
    const options = Array.from((screen.getByLabelText('Status') as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(['in_progress', 'todo', 'in_review', 'done']);
  });

  it('sends the version it started from', async () => {
    let sent: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      routeFetch({
        [`GET /api/bff/orgs/${ORG_ID}/members`]: () => members,
        [`PATCH /api/bff/orgs/${ORG_ID}/tasks/t1`]: (init) => {
          sent = JSON.parse(String(init?.body));
          return { status: 200, body: { data: { ...task, title: 'Write better copy', version: 4 } } };
        },
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<TaskEditor task={task} />);
    await user.clear(screen.getByLabelText('Title'));
    await user.type(screen.getByLabelText('Title'), 'Write better copy');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(sent).toEqual({ version: 3, title: 'Write better copy' });
  });

  it("CAPSTONE: on a version conflict it shows the other person's change instead of overwriting it", async () => {
    const theirs = { ...task, title: 'Write launch copy (Omar)', status: 'in_review', version: 4, assigneeName: 'Omar Owner' };
    vi.stubGlobal(
      'fetch',
      routeFetch({
        [`GET /api/bff/orgs/${ORG_ID}/members`]: () => members,
        [`PATCH /api/bff/orgs/${ORG_ID}/tasks/t1`]: () => ({
          status: 409,
          body: { error: { code: 'VERSION_CONFLICT', message: 'Someone else changed this task.', details: { current: theirs } } },
        }),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<TaskEditor task={task} />);
    await user.selectOptions(screen.getByLabelText('Status'), 'done');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Someone else changed this task');
    expect(alert).toHaveTextContent('Write launch copy (Omar)');
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /use their version/i }));
    expect(screen.getByLabelText('Title')).toHaveValue('Write launch copy (Omar)');
  });

  it('CAPSTONE: "keep my changes" re-applies only my edits on top of the newer version', async () => {
    const theirs = { ...task, title: 'Title from Omar', version: 4 };
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      routeFetch({
        [`GET /api/bff/orgs/${ORG_ID}/members`]: () => members,
        [`PATCH /api/bff/orgs/${ORG_ID}/tasks/t1`]: (init) => {
          sent.push(JSON.parse(String(init?.body)));
          return sent.length === 1
            ? { status: 409, body: { error: { code: 'VERSION_CONFLICT', message: 'Conflict', details: { current: theirs } } } }
            : { status: 200, body: { data: { ...theirs, priority: 'high', version: 5 } } };
        },
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<TaskEditor task={task} />);
    await user.selectOptions(screen.getByLabelText('Priority'), 'high');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await user.click(await screen.findByRole('button', { name: /keep my changes/i }));
    expect(screen.getByLabelText('Title')).toHaveValue('Title from Omar');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await screen.findByText('Saved.');
    expect(sent[1]).toEqual({ version: 4, priority: 'high' }); // the title is not sent back
  });

  it('is read-only for auditors', () => {
    vi.stubGlobal('fetch', routeFetch({ [`GET /api/bff/orgs/${ORG_ID}/members`]: () => members }));
    renderWithProviders(<TaskEditor task={task} />, { role: 'auditor', userId: 'someone-else' });
    expect(screen.getByLabelText('Title')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /save changes/i })).not.toBeInTheDocument();
  });
});
