import { describe, expect, it } from 'vitest';
import { can } from '../../src/lib/permissions.js';
import { decodeCursor, encodeCursor, paginate } from '../../src/lib/pagination.js';
import { findTaskReferences, verifyGithubSignature } from '../../src/modules/integrations/github.js';
import { hmacSha256, safeEqual } from '../../src/lib/crypto.js';
import { planNotifications } from '../../src/jobs/recipients.js';
import { matches, type EventRow } from '../../src/modules/workflows/engine.js';
import { isPrivateAddress, signPayload } from '../../src/modules/webhooks/delivery.js';
import { safeFileName } from '../../src/modules/attachments/index.js';
import { loadEnv } from '../../src/config/env.js';
import { ALLOWED_TRANSITIONS } from '../../src/modules/tasks/schemas.js';
import { isRetryable, HttpError } from '../../src/lib/http-client.js';

const event = (over: Partial<EventRow>): EventRow => ({
  id: 1,
  org_id: 'o',
  project_id: 'p',
  task_id: 't',
  actor_id: 'actor',
  actor_kind: 'user',
  type: 'task.created',
  payload: {},
  ...over,
});

describe('permissions', () => {
  it.each([
    ['org_owner', 'members:manage', true],
    ['project_manager', 'projects:write', true],
    ['member', 'projects:write', false],
    ['member', 'tasks:write', true],
    ['member', 'tasks:write_any', false],
    ['auditor', 'audit:read', true],
    ['auditor', 'tasks:write', false],
    ['project_manager', 'audit:read', false],
  ] as const)('%s %s → %s', (role, permission, expected) => {
    expect(can(role, permission)).toBe(expected);
  });
});

describe('task state machine', () => {
  it('does not allow skipping review backwards to todo from done', () => {
    expect(ALLOWED_TRANSITIONS.done).not.toContain('todo');
    expect(ALLOWED_TRANSITIONS.todo).toContain('in_progress');
  });
});

describe('keyset pagination', () => {
  it('round-trips a cursor and rejects garbage', () => {
    const c = { createdAt: '2026-01-01T00:00:00.000Z', id: 'abc' };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
    expect(() => decodeCursor('not-a-cursor')).toThrow(/cursor/i);
    expect(decodeCursor(undefined)).toBeNull();
  });
  it('returns a next cursor only when there are more rows', () => {
    const rows = [1, 2, 3].map((i) => ({ id: String(i), created_at: new Date(2026, 0, i) }));
    expect(paginate(rows, 2).nextCursor).not.toBeNull();
    expect(paginate(rows, 3).nextCursor).toBeNull();
  });
});

describe('GitHub integration helpers', () => {
  it('finds closing and plain references for the org key only', () => {
    expect(findTaskReferences('Fixes ACME-12, refs ACME-3 and GLX-9', 'ACME')).toEqual([
      { number: 12, closes: true },
      { number: 3, closes: false },
    ]);
  });
  it('verifies signatures in constant time and rejects tampering', () => {
    const body = Buffer.from('{"a":1}');
    const sig = `sha256=${hmacSha256('s3cret-value-123', body)}`;
    expect(verifyGithubSignature('s3cret-value-123', body, sig)).toBe(true);
    expect(verifyGithubSignature('s3cret-value-123', Buffer.from('{"a":2}'), sig)).toBe(false);
    expect(verifyGithubSignature('s3cret-value-123', body, undefined)).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('notification planning', () => {
  it('never notifies the person who caused the event, and never twice', () => {
    const out = planNotifications(
      event({ type: 'task.status_changed', payload: { to: 'done', key: 'ACME-1', title: 'X' } }),
      { assigneeId: 'u1', createdBy: 'u1' },
      [],
    );
    expect(out).toHaveLength(1);
    const self = planNotifications(event({ type: 'task.assigned', payload: { to: 'actor' } }), null, []);
    expect(self).toHaveLength(0);
  });
  it('tells owners when a member joins', () => {
    expect(planNotifications(event({ type: 'member.joined' }), null, ['o1', 'o2'])).toHaveLength(2);
  });
});

describe('workflow conditions', () => {
  it('matches on target status and priority', () => {
    const e = event({ type: 'task.status_changed', payload: { from: 'in_progress', to: 'in_review' } });
    expect(matches({ toStatus: 'in_review' }, e, { priority: 'high', projectId: 'p' })).toBe(true);
    expect(matches({ toStatus: 'done' }, e, { priority: 'high', projectId: 'p' })).toBe(false);
    expect(matches({ priority: 'low' }, e, { priority: 'high', projectId: 'p' })).toBe(false);
  });
});

describe('webhook safety', () => {
  it('detects private addresses', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '192.168.1.5', '172.20.0.1', '169.254.169.254', '::1'])
      expect(isPrivateAddress(ip)).toBe(true);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
  });
  it('signs timestamp and body together', () => {
    expect(signPayload('k', '1', 'b')).not.toBe(signPayload('k', '2', 'b'));
  });
  it('cleans uploaded file names', () => {
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('re"port\n.pdf')).toBe('re_port_.pdf');
  });
});

describe('outbound retries', () => {
  it('retries server errors and timeouts but not client errors', () => {
    expect(isRetryable(new HttpError(503, 'x'))).toBe(true);
    expect(isRetryable(new HttpError(429, 'x'))).toBe(true);
    expect(isRetryable(new HttpError(400, 'x'))).toBe(false);
    expect(isRetryable(new TypeError('fetch failed'))).toBe(true);
  });
});

describe('configuration', () => {
  it('fails fast with a readable message and no secret values', () => {
    expect(() => loadEnv({ DATABASE_URL: 'nope', JWT_ACCESS_SECRET: 'short' })).toThrow(/DATABASE_URL.*JWT_ACCESS_SECRET/s);
  });
});
