// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { onRequest } from '../../../functions/api/share/store/[id]/extend';
import { OTHER, OWNER, authHeaders, makeEnv, req, seedShare, type TestEnv } from './fakes';

let env: TestEnv;
beforeEach(() => {
  env = makeEnv();
});

const call = (id: string, request: Request) => onRequest({ request, env, params: { id } });
const extend = async (id: string, user: typeof OWNER | null, body: unknown = { ttlDays: 7 }) =>
  call(
    id,
    req(`/api/share/store/${id}/extend`, {
      method: 'POST',
      headers: user ? await authHeaders(user) : {},
      body,
    }),
  );

describe('POST /api/share/store/:id/extend', () => {
  it('only accepts POST', async () => {
    expect((await call('a', req('/api/share/store/a/extend'))).status).toBe(405);
  });

  it('requires auth', async () => {
    await seedShare(env, { id: 'a' });
    expect((await extend('a', null)).status).toBe(401);
  });

  it('forbids non-owners', async () => {
    await seedShare(env, { id: 'a' });
    expect((await extend('a', OTHER)).status).toBe(403);
  });

  it('404s for unknown and deleted shares', async () => {
    expect((await extend('nope', OWNER)).status).toBe(404);
    await seedShare(env, { id: 'del', deleted: true });
    expect((await extend('del', OWNER)).status).toBe(404);
  });

  it('rejects an unsupported ttlDays', async () => {
    await seedShare(env, { id: 'a' });
    expect((await extend('a', OWNER, { ttlDays: 3 })).status).toBe(400);
  });

  it('extends expiry from now for the owner', async () => {
    await seedShare(env, { id: 'a', expiresInMs: 60_000 });
    const res = await extend('a', OWNER, { ttlDays: 90 });
    expect(res.status).toBe(200);
    const days = Math.round((env.SHARE_DB.rows.get('a')!.expires_at - Date.now()) / 86_400_000);
    expect(days).toBe(90);
  });

  it('404s when the stored content is gone (cannot revive a purged share)', async () => {
    await seedShare(env, { id: 'a', expiresInMs: -1000, withPayload: false });
    expect((await extend('a', OWNER)).status).toBe(404);
  });

  it('can revive an expired share whose content still exists', async () => {
    await seedShare(env, { id: 'a', expiresInMs: -1000 });
    expect((await extend('a', OWNER)).status).toBe(200);
    expect(env.SHARE_DB.rows.get('a')!.expires_at).toBeGreaterThan(Date.now());
  });
});
