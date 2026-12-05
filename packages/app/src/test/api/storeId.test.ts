// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { onRequest } from '../../../functions/api/share/store/[id]';
import { OTHER, OWNER, authHeaders, makeEnv, req, seedShare, type TestEnv } from './fakes';

const EXPIRED = -1000;

let env: TestEnv;
beforeEach(() => {
  env = makeEnv();
});

function call(id: string, request: Request) {
  return onRequest({ request, env, params: { id } });
}

describe('GET /api/share/store/:id', () => {
  describe('active shares (unchanged behaviour)', () => {
    it('serves a public share anonymously, isOwner false', async () => {
      await seedShare(env, { id: 'pub', visibility: 'public' });
      const res = await call('pub', req('/api/share/store/pub'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({
        id: 'pub',
        visibility: 'public',
        status: 'active',
        isOwner: false,
      });
      expect(body.markdown).toContain('Seeded tree');
    });

    it('serves a public share to a non-owner user, isOwner false', async () => {
      await seedShare(env, { id: 'pub', visibility: 'public' });
      const res = await call(
        'pub',
        req('/api/share/store/pub', { headers: await authHeaders(OTHER) }),
      );
      expect(res.status).toBe(200);
      expect((await res.json()).isOwner).toBe(false);
    });

    it('requires auth for a private share (anonymous)', async () => {
      await seedShare(env, { id: 'priv', visibility: 'private' });
      const res = await call('priv', req('/api/share/store/priv'));
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ error: 'AUTH_REQUIRED', private: true });
    });

    it('refuses a private share to a non-owner user', async () => {
      await seedShare(env, { id: 'priv', visibility: 'private' });
      const res = await call(
        'priv',
        req('/api/share/store/priv', { headers: await authHeaders(OTHER) }),
      );
      expect(res.status).toBe(401);
    });

    it('serves a private share to its owner', async () => {
      await seedShare(env, { id: 'priv', visibility: 'private' });
      const res = await call(
        'priv',
        req('/api/share/store/priv', { headers: await authHeaders(OWNER) }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ isOwner: true, status: 'active' });
    });

    it('returns LINK_UNAVAILABLE/not_found for an unknown id', async () => {
      const res = await call('nope', req('/api/share/store/nope'));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'LINK_UNAVAILABLE', reason: 'not_found' });
    });

    it('returns LINK_UNAVAILABLE/not_found when the stored content is missing', async () => {
      await seedShare(env, { id: 'gone', withPayload: false });
      const res = await call('gone', req('/api/share/store/gone'));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'LINK_UNAVAILABLE', reason: 'not_found' });
    });
  });

  describe('expired shares: non-owners (behaviour must not change)', () => {
    it('anonymous gets LINK_UNAVAILABLE/expired for a public share', async () => {
      await seedShare(env, { id: 'old', visibility: 'public', expiresInMs: EXPIRED });
      const res = await call('old', req('/api/share/store/old'));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'LINK_UNAVAILABLE', reason: 'expired' });
    });

    it('a non-owner user gets expired for a public share', async () => {
      await seedShare(env, { id: 'old', visibility: 'public', expiresInMs: EXPIRED });
      const res = await call(
        'old',
        req('/api/share/store/old', { headers: await authHeaders(OTHER) }),
      );
      expect(res.status).toBe(404);
      expect((await res.json()).reason).toBe('expired');
    });

    it('anonymous gets expired (not AUTH_REQUIRED) for a private share', async () => {
      await seedShare(env, { id: 'old', visibility: 'private', expiresInMs: EXPIRED });
      const res = await call('old', req('/api/share/store/old'));
      expect(res.status).toBe(404);
      expect((await res.json()).reason).toBe('expired');
    });

    it('a non-owner user gets expired for a private share and never sees content', async () => {
      await seedShare(env, { id: 'old', visibility: 'private', expiresInMs: EXPIRED });
      const res = await call(
        'old',
        req('/api/share/store/old', { headers: await authHeaders(OTHER) }),
      );
      expect(res.status).toBe(404);
      const text = JSON.stringify(await res.json());
      expect(text).not.toContain('Seeded tree');
    });
  });

  describe('expired shares: owner', () => {
    it.each(['public', 'private'] as const)(
      'can read their expired %s share',
      async (visibility) => {
        await seedShare(env, { id: 'old', visibility, expiresInMs: EXPIRED });
        const res = await call(
          'old',
          req('/api/share/store/old', { headers: await authHeaders(OWNER) }),
        );
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body).toMatchObject({ id: 'old', status: 'expired', isOwner: true });
        expect(body.markdown).toContain('Seeded tree');
      },
    );

    it('gets LINK_UNAVAILABLE/expired when the content was purged from KV', async () => {
      await seedShare(env, { id: 'old', expiresInMs: EXPIRED, withPayload: false });
      const res = await call(
        'old',
        req('/api/share/store/old', { headers: await authHeaders(OWNER) }),
      );
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'LINK_UNAVAILABLE', reason: 'expired' });
    });

    it('cannot read a deleted share even when owner', async () => {
      await seedShare(env, { id: 'del', deleted: true, expiresInMs: EXPIRED });
      const res = await call(
        'del',
        req('/api/share/store/del', { headers: await authHeaders(OWNER) }),
      );
      expect(res.status).toBe(404);
      expect((await res.json()).reason).toBe('deleted');
    });
  });

  it('deleted shares are unavailable to everyone', async () => {
    await seedShare(env, { id: 'del', deleted: true });
    const res = await call('del', req('/api/share/store/del'));
    expect(res.status).toBe(404);
    expect((await res.json()).reason).toBe('deleted');
  });
});

describe('writes on expired shares stay blocked', () => {
  it('PATCH by the owner returns expired', async () => {
    await seedShare(env, { id: 'old', expiresInMs: EXPIRED });
    const res = await call(
      'old',
      req('/api/share/store/old', {
        method: 'PATCH',
        headers: await authHeaders(OWNER),
        body: { visibility: 'private' },
      }),
    );
    expect(res.status).toBe(404);
    expect((await res.json()).reason).toBe('expired');
    expect(env.SHARE_DB.rows.get('old')?.visibility).toBe('public');
  });

  it('DELETE by the owner returns expired and keeps the row', async () => {
    await seedShare(env, { id: 'old', expiresInMs: EXPIRED });
    const res = await call(
      'old',
      req('/api/share/store/old', { method: 'DELETE', headers: await authHeaders(OWNER) }),
    );
    expect(res.status).toBe(404);
    expect(env.SHARE_DB.rows.has('old')).toBe(true);
  });
});

describe('PATCH /api/share/store/:id', () => {
  it('requires auth', async () => {
    await seedShare(env, { id: 'a' });
    const res = await call(
      'a',
      req('/api/share/store/a', { method: 'PATCH', body: { visibility: 'private' } }),
    );
    expect(res.status).toBe(401);
  });

  it('forbids non-owners', async () => {
    await seedShare(env, { id: 'a' });
    const res = await call(
      'a',
      req('/api/share/store/a', {
        method: 'PATCH',
        headers: await authHeaders(OTHER),
        body: { visibility: 'private' },
      }),
    );
    expect(res.status).toBe(403);
    expect(env.SHARE_DB.rows.get('a')?.visibility).toBe('public');
  });

  it('lets the owner change visibility', async () => {
    await seedShare(env, { id: 'a' });
    const res = await call(
      'a',
      req('/api/share/store/a', {
        method: 'PATCH',
        headers: await authHeaders(OWNER),
        body: { visibility: 'private' },
      }),
    );
    expect(res.status).toBe(200);
    expect(env.SHARE_DB.rows.get('a')?.visibility).toBe('private');
  });

  it('rejects an invalid visibility', async () => {
    await seedShare(env, { id: 'a' });
    const res = await call(
      'a',
      req('/api/share/store/a', {
        method: 'PATCH',
        headers: await authHeaders(OWNER),
        body: { visibility: 'nope' },
      }),
    );
    expect(res.status).toBe(400);
  });

  it('updates markdown and bumps the revision', async () => {
    await seedShare(env, { id: 'a' });
    const res = await call(
      'a',
      req('/api/share/store/a', {
        method: 'PATCH',
        headers: await authHeaders(OWNER),
        body: { markdown: '# New\n\n- Changed', name: 'New' },
      }),
    );
    expect(res.status).toBe(200);
    const row = env.SHARE_DB.rows.get('a')!;
    expect(row.kv_key).toBe('share:a:v2');
    expect(env.SHARE_KV.store.has('share:a:v1')).toBe(false);
    expect(JSON.parse(env.SHARE_KV.store.get('share:a:v2')!).markdown).toBe('# New\n\n- Changed');
  });
});

describe('DELETE /api/share/store/:id', () => {
  it('forbids non-owners and keeps the share', async () => {
    await seedShare(env, { id: 'a' });
    const res = await call(
      'a',
      req('/api/share/store/a', { method: 'DELETE', headers: await authHeaders(OTHER) }),
    );
    expect(res.status).toBe(403);
    expect(env.SHARE_DB.rows.has('a')).toBe(true);
  });

  it('removes row and content for the owner', async () => {
    await seedShare(env, { id: 'a' });
    const res = await call(
      'a',
      req('/api/share/store/a', { method: 'DELETE', headers: await authHeaders(OWNER) }),
    );
    expect(res.status).toBe(200);
    expect(env.SHARE_DB.rows.has('a')).toBe(false);
    expect(env.SHARE_KV.store.has('share:a:v1')).toBe(false);
  });
});

describe('endpoint plumbing', () => {
  it('answers OPTIONS with 204', async () => {
    const res = await call('a', req('/api/share/store/a', { method: 'OPTIONS' }));
    expect(res.status).toBe(204);
  });

  it('404s when the feature flag is off', async () => {
    env = makeEnv({ FEATURE_STORED_SHARE_ENABLED: 'false' });
    const res = await call('a', req('/api/share/store/a'));
    expect(res.status).toBe(404);
  });

  it('500s when bindings are missing', async () => {
    env = makeEnv({ AUTH_SESSION_SECRET: '' });
    const res = await call('a', req('/api/share/store/a'));
    expect(res.status).toBe(500);
  });
});
