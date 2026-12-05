// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { onRequest } from '../../../functions/api/share/store/index';
import { OTHER, OWNER, authHeaders, makeEnv, req, seedShare, type TestEnv } from './fakes';

let env: TestEnv;
beforeEach(() => {
  env = makeEnv();
});

const call = (request: Request) => onRequest({ request, env, params: {} });

describe('POST /api/share/store (create)', () => {
  it('requires auth', async () => {
    const res = await call(
      req('/api/share/store', { method: 'POST', body: { markdown: '# T', visibility: 'private' } }),
    );
    expect(res.status).toBe(401);
  });

  it('creates a share owned by the caller with a default 30 day TTL', async () => {
    const res = await call(
      req('/api/share/store', {
        method: 'POST',
        headers: await authHeaders(OWNER),
        body: { markdown: '# T\n\n- Outcome', visibility: 'private', name: 'T' },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ visibility: 'private', status: 'active' });
    expect(body.link).toBe(`https://ost.test/s/${body.id}`);
    const row = env.SHARE_DB.rows.get(body.id)!;
    expect(row.owner_sub).toBe(OWNER.sub);
    const days = Math.round((row.expires_at - Date.now()) / 86_400_000);
    expect(days).toBe(30);
    expect(env.SHARE_KV.store.has(row.kv_key)).toBe(true);
  });

  it.each([1, 7, 30, 90])('accepts ttlDays=%i', async (ttlDays) => {
    const res = await call(
      req('/api/share/store', {
        method: 'POST',
        headers: await authHeaders(OWNER),
        body: { markdown: '# T', visibility: 'public', ttlDays },
      }),
    );
    expect(res.status).toBe(200);
  });

  it('rejects an unsupported ttlDays', async () => {
    const res = await call(
      req('/api/share/store', {
        method: 'POST',
        headers: await authHeaders(OWNER),
        body: { markdown: '# T', visibility: 'public', ttlDays: 5 },
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rejects an invalid visibility', async () => {
    const res = await call(
      req('/api/share/store', {
        method: 'POST',
        headers: await authHeaders(OWNER),
        body: { markdown: '# T', visibility: 'friends' },
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rejects empty markdown', async () => {
    const res = await call(
      req('/api/share/store', {
        method: 'POST',
        headers: await authHeaders(OWNER),
        body: { markdown: '', visibility: 'private' },
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rejects oversized markdown', async () => {
    const res = await call(
      req('/api/share/store', {
        method: 'POST',
        headers: await authHeaders(OWNER),
        body: { markdown: 'x'.repeat(300 * 1024), visibility: 'private' },
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rate limits after 60 creates per minute', async () => {
    const headers = await authHeaders(OWNER);
    const make = () =>
      call(
        req('/api/share/store', {
          method: 'POST',
          headers,
          body: { markdown: '# T', visibility: 'private' },
        }),
      );
    for (let i = 0; i < 60; i += 1) expect((await make()).status).toBe(200);
    expect((await make()).status).toBe(429);
  });
});

describe('GET /api/share/store (list)', () => {
  it('requires auth', async () => {
    expect((await call(req('/api/share/store'))).status).toBe(401);
  });

  it("only lists the caller's own shares, including expired ones with status", async () => {
    await seedShare(env, { id: 'mine-active', owner: OWNER });
    await seedShare(env, { id: 'mine-old', owner: OWNER, expiresInMs: -1000 });
    await seedShare(env, { id: 'theirs', owner: OTHER, visibility: 'public' });
    const res = await call(req('/api/share/store', { headers: await authHeaders(OWNER) }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(2);
    const byId = Object.fromEntries(
      body.items.map((i: { id: string; status: string }) => [i.id, i.status]),
    );
    expect(byId).toEqual({ 'mine-active': 'active', 'mine-old': 'expired' });
  });

  it('omits deleted shares', async () => {
    await seedShare(env, { id: 'del', owner: OWNER, deleted: true });
    const body = await (
      await call(req('/api/share/store', { headers: await authHeaders(OWNER) }))
    ).json();
    expect(body.total).toBe(0);
    expect(body.items).toEqual([]);
  });

  it('paginates and clamps pageSize', async () => {
    for (let i = 0; i < 3; i += 1) await seedShare(env, { id: `s${i}`, owner: OWNER });
    const body = await (
      await call(req('/api/share/store?page=2&pageSize=2', { headers: await authHeaders(OWNER) }))
    ).json();
    expect(body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(body.items).toHaveLength(1);

    const big = await (
      await call(req('/api/share/store?pageSize=9999', { headers: await authHeaders(OWNER) }))
    ).json();
    expect(big.pageSize).toBe(100);
  });
});

describe('plumbing', () => {
  it('405s on unsupported methods', async () => {
    expect((await call(req('/api/share/store', { method: 'DELETE' }))).status).toBe(405);
  });
});
