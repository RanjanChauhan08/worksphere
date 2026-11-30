import { describe, expect, it } from 'vitest';
import { openApiDocument } from '../../src/modules/health/docs.js';
import { api } from '../helpers.js';

type Paths = Record<string, Record<string, unknown>>;
const METHODS = ['get', 'post', 'patch', 'delete'] as const;
const ZERO = '00000000-0000-4000-8000-000000000000';

describe('API documentation', () => {
  it('serves the spec and Swagger UI', async () => {
    const spec = await api().get('/api/v1/openapi.json');
    expect(spec.body.openapi).toBe('3.0.3');
    expect((await api().get('/api/docs/')).text).toContain('swagger-ui');
  });

  it('every documented operation exists in the running API (docs match the code)', async () => {
    const paths = openApiDocument.paths as Paths;
    const missing: string[] = [];
    let checked = 0;
    for (const [template, ops] of Object.entries(paths)) {
      const url = '/api/v1' + template.replace(/\{orgSlug\}/g, 'acme').replace(/\{[^}]+\}/g, ZERO);
      for (const method of METHODS) {
        if (!ops[method]) continue;
        checked++;
        const res = await api()[method](url).send({});
        if (res.body?.error?.code === 'ROUTE_NOT_FOUND') missing.push(`${method.toUpperCase()} ${template}`);
      }
    }
    expect(missing).toEqual([]);
    expect(checked).toBeGreaterThan(50);
  });
});
