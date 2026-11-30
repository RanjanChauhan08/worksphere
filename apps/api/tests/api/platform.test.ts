import { describe, expect, it } from 'vitest';
import { api } from '../helpers.js';
import { errorHandler } from '../../src/middleware/error-handler.js';

describe('operational endpoints', () => {
  it('health, readiness and metrics respond', async () => {
    expect((await api().get('/health')).body.status).toBe('ok');
    const ready = await api().get('/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.checks).toEqual({ database: 'ok', redis: 'ok' });
    const metrics = await api().get('/metrics');
    expect(metrics.text).toContain('http_request_duration_seconds');
  });

  it('echoes a safe X-Request-Id and replaces an unsafe one', async () => {
    expect((await api().get('/health').set('X-Request-Id', 'abc12345-trace')).headers['x-request-id']).toBe('abc12345-trace');
    expect((await api().get('/health').set('X-Request-Id', '<script>')).headers['x-request-id']).not.toBe('<script>');
  });

  it('returns the standard error shape for unknown routes', async () => {
    const res = await api().get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'ROUTE_NOT_FOUND' });
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('hides internal errors: generic message, no stack trace', () => {
    let status = 0;
    let body: unknown;
    const res = { status: (s: number) => ((status = s), res), json: (b: unknown) => (body = b) } as never;
    errorHandler(new Error('database password is hunter2'), { requestId: 'req-1' } as never, res, () => undefined);
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('hunter2');
    expect(body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.', requestId: 'req-1' } });
  });

  it('sets security headers and hides the framework', async () => {
    const res = await api().get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
