// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCliAuthCode,
  createCliBearerToken,
  createRefreshToken,
  createSessionCookie,
} from '../../../functions/_auth';
import { onRequest as login } from '../../../functions/api/auth/login';
import { onRequest as callback } from '../../../functions/api/auth/callback';
import { onRequest as cliCallback } from '../../../functions/api/auth/cli/callback';
import { onRequest as token } from '../../../functions/api/auth/token';
import { onRequest as refresh } from '../../../functions/api/auth/refresh';
import { onRequest as me } from '../../../functions/api/auth/me';
import { onRequest as logout } from '../../../functions/api/auth/logout';
import { OTHER, OWNER, SECRET, authHeaders, makeEnv, req, type TestEnv } from './fakes';

let env: TestEnv;
beforeEach(() => {
  env = makeEnv();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ctx = (request: Request) => ({ request, env, params: {} });

/** Turn a Set-Cookie value into a Cookie request header. */
const asCookie = (setCookie: string) => setCookie.split(';')[0];

/** Convert a Set-Cookie header list to a plain array. */
const setCookies = (res: Response) => res.headers.getSetCookie();

describe('GET /api/auth/login', () => {
  it('redirects to GitHub with a state cookie', async () => {
    const res = await login(ctx(req('/api/auth/login?provider=github&returnTo=/s/abc')));
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get('location')!);
    expect(location.origin + location.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(location.searchParams.get('client_id')).toBe('id');
    expect(location.searchParams.get('redirect_uri')).toBe('https://ost.test/api/auth/callback');
    expect(location.searchParams.get('state')).toBeTruthy();
    const [cookie] = setCookies(res);
    expect(cookie).toContain('ost_oauth_state=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
  });

  it('rejects unknown providers', async () => {
    expect((await login(ctx(req('/api/auth/login?provider=gitlab')))).status).toBe(400);
    expect((await login(ctx(req('/api/auth/login')))).status).toBe(400);
  });

  it('only allows GET', async () => {
    expect(
      (await login(ctx(req('/api/auth/login?provider=github', { method: 'POST' })))).status,
    ).toBe(405);
  });

  it('404s when the feature is off and 500s when env is missing', async () => {
    env = makeEnv({ FEATURE_STORED_SHARE_ENABLED: 'false' });
    expect((await login(ctx(req('/api/auth/login?provider=github')))).status).toBe(404);
    env = makeEnv({ GITHUB_CLIENT_ID: '' });
    expect((await login(ctx(req('/api/auth/login?provider=github')))).status).toBe(500);
  });
});

describe('GET /api/auth/callback', () => {
  async function startLogin(returnTo = '/s/abc') {
    const res = await login(
      ctx(req(`/api/auth/login?provider=github&returnTo=${encodeURIComponent(returnTo)}`)),
    );
    const state = new URL(res.headers.get('location')!).searchParams.get('state')!;
    return { state, cookie: asCookie(setCookies(res)[0]) };
  }

  function stubGithub(
    profile: Record<string, unknown> = { id: 42, login: 'octo', name: 'Octo Cat' },
  ) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('access_token')) return Response.json({ access_token: 'gh-token' });
        if (url.includes('api.github.com/user')) return Response.json(profile);
        throw new Error(`unexpected fetch ${url}`);
      }),
    );
  }

  it('requires state and code', async () => {
    expect((await callback(ctx(req('/api/auth/callback')))).status).toBe(400);
    expect((await callback(ctx(req('/api/auth/callback?state=x')))).status).toBe(400);
  });

  it('rejects a missing or mismatched state cookie', async () => {
    const { state } = await startLogin();
    const noCookie = await callback(ctx(req(`/api/auth/callback?state=${state}&code=c`)));
    expect(noCookie.status).toBe(400);

    const { cookie } = await startLogin();
    const wrongState = await callback(
      ctx(req('/api/auth/callback?state=forged&code=c', { headers: { cookie } })),
    );
    expect(wrongState.status).toBe(400);
  });

  it('rejects a tampered state cookie', async () => {
    const { state, cookie } = await startLogin();
    const tampered = cookie.slice(0, -3) + 'abc';
    const res = await callback(
      ctx(req(`/api/auth/callback?state=${state}&code=c`, { headers: { cookie: tampered } })),
    );
    expect(res.status).toBe(400);
  });

  it('rejects an expired state (older than 10 minutes)', async () => {
    const { state, cookie } = await startLogin();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    const res = await callback(
      ctx(req(`/api/auth/callback?state=${state}&code=c`, { headers: { cookie } })),
    );
    expect(res.status).toBe(400);
  });

  it('creates a session, redirects to returnTo and clears the state cookie', async () => {
    stubGithub();
    const { state, cookie } = await startLogin('/s/abc');
    const res = await callback(
      ctx(req(`/api/auth/callback?state=${state}&code=c`, { headers: { cookie } })),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/s/abc');
    const cookies = setCookies(res);
    expect(cookies.some((c) => c.startsWith('ost_session=') && c.includes('Max-Age=2592000'))).toBe(
      true,
    );
    expect(
      cookies.some((c) => c.startsWith('ost_oauth_state=;') || c.includes('ost_oauth_state=; ')),
    ).toBe(true);

    // The session cookie authenticates /me
    const session = asCookie(cookies.find((c) => c.startsWith('ost_session='))!);
    const meRes = await me(ctx(req('/api/auth/me', { headers: { cookie: session } })));
    expect((await meRes.json()).user).toMatchObject({ sub: 'github:42', name: 'Octo Cat' });
  });

  it('does not allow open redirects through returnTo', async () => {
    stubGithub();
    for (const evil of ['//evil.com', 'https://evil.com', 'evil']) {
      const { state, cookie } = await startLogin(evil);
      const res = await callback(
        ctx(req(`/api/auth/callback?state=${state}&code=c`, { headers: { cookie } })),
      );
      expect(res.headers.get('location')).toBe('/');
    }
  });

  it('returns 400 when GitHub rejects the code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'bad_verification_code' })),
    );
    const { state, cookie } = await startLogin();
    const res = await callback(
      ctx(req(`/api/auth/callback?state=${state}&code=c`, { headers: { cookie } })),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('bad_verification_code');
  });
});

describe('GET /api/auth/cli/callback', () => {
  const call = async (query: string, user: typeof OWNER | null = OWNER) => {
    const cookie = user ? asCookie(await createSessionCookie(user, SECRET)) : undefined;
    return cliCallback(
      ctx(req(`/api/auth/cli/callback${query}`, { headers: cookie ? { cookie } : {} })),
    );
  };

  it('requires a browser session', async () => {
    expect((await call('?redirectUri=http://127.0.0.1:5555/callback', null)).status).toBe(401);
  });

  it('requires a redirectUri', async () => {
    expect((await call('')).status).toBe(400);
    expect((await call('?redirectUri=not-a-url')).status).toBe(400);
  });

  it.each([
    'https://127.0.0.1:5555/callback',
    'http://evil.com:5555/callback',
    'http://127.0.0.1.evil.com:5555/callback',
    'http://127.0.0.1:80/callback',
    'http://127.0.0.1:1023/callback',
  ])('rejects redirectUri %s', async (uri) => {
    expect((await call(`?redirectUri=${encodeURIComponent(uri)}`)).status).toBe(400);
  });

  it.each(['http://127.0.0.1:5555/callback', 'http://localhost:8123/callback'])(
    'redirects to %s with a one-time code that /token accepts',
    async (uri) => {
      const res = await call(`?redirectUri=${encodeURIComponent(uri)}`);
      expect(res.status).toBe(302);
      const target = new URL(res.headers.get('location')!);
      expect(target.origin + target.pathname).toBe(uri);
      const code = target.searchParams.get('code')!;

      const tokenRes = await token(ctx(req('/api/auth/token', { method: 'POST', body: { code } })));
      expect(tokenRes.status).toBe(200);
      expect((await tokenRes.json()).user.sub).toBe(OWNER.sub);
    },
  );
});

describe('POST /api/auth/token', () => {
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    token(ctx(req('/api/auth/token', { method: 'POST', body, headers })));

  it('only allows POST', async () => {
    expect((await token(ctx(req('/api/auth/token')))).status).toBe(405);
  });

  it('issues access + refresh tokens for a valid code', async () => {
    const code = await createCliAuthCode(OWNER, SECRET);
    const res = await post({ code });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ tokenType: 'Bearer', expiresIn: 3600, user: { sub: OWNER.sub } });

    // The access token works as a bearer
    const meRes = await me(
      ctx(req('/api/auth/me', { headers: { Authorization: `Bearer ${body.accessToken}` } })),
    );
    expect((await meRes.json()).user.sub).toBe(OWNER.sub);
  });

  it('rejects invalid, tampered, wrong-secret and wrong-type codes', async () => {
    const good = await createCliAuthCode(OWNER, SECRET);
    expect((await post({ code: 'garbage' })).status).toBe(400);
    expect((await post({ code: good.slice(0, -2) + 'xx' })).status).toBe(400);
    expect((await post({ code: await createCliAuthCode(OWNER, 'other-secret') })).status).toBe(400);
    // a refresh token must not be usable as a code
    expect((await post({ code: await createRefreshToken(OWNER, SECRET) })).status).toBe(400);
  });

  it('rejects an expired code (3 minute lifetime)', async () => {
    const code = await createCliAuthCode(OWNER, SECRET);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 4 * 60 * 1000);
    expect((await post({ code })).status).toBe(400);
  });

  it('falls back to the browser session when no code is given', async () => {
    const cookie = asCookie(await createSessionCookie(OWNER, SECRET));
    expect((await post({}, { cookie })).status).toBe(200);
  });

  it('requires auth when there is neither code nor session', async () => {
    expect((await post({})).status).toBe(401);
  });
});

describe('POST /api/auth/refresh', () => {
  const post = (body: unknown) => refresh(ctx(req('/api/auth/refresh', { method: 'POST', body })));

  it('only allows POST', async () => {
    expect((await refresh(ctx(req('/api/auth/refresh')))).status).toBe(405);
  });

  it('requires a refreshToken', async () => {
    expect((await post({})).status).toBe(400);
  });

  it('rotates tokens for a valid refresh token', async () => {
    const res = await post({ refreshToken: await createRefreshToken(OTHER, SECRET) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.sub).toBe(OTHER.sub);
    expect(body.accessToken).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();
  });

  it('rejects an access token used as a refresh token, and bad signatures', async () => {
    expect((await post({ refreshToken: await createCliBearerToken(OWNER, SECRET) })).status).toBe(
      401,
    );
    expect((await post({ refreshToken: await createRefreshToken(OWNER, 'other') })).status).toBe(
      401,
    );
    expect((await post({ refreshToken: 'nope' })).status).toBe(401);
  });

  it('rejects an expired refresh token (30 day lifetime)', async () => {
    const refreshToken = await createRefreshToken(OWNER, SECRET);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 31 * 24 * 60 * 60 * 1000);
    expect((await post({ refreshToken })).status).toBe(401);
  });
});

describe('GET /api/auth/me', () => {
  it('returns null user when anonymous', async () => {
    const body = await (await me(ctx(req('/api/auth/me')))).json();
    expect(body).toEqual({ user: null, featureEnabled: true });
  });

  it('accepts a bearer token', async () => {
    const res = await me(ctx(req('/api/auth/me', { headers: await authHeaders(OWNER) })));
    expect((await res.json()).user.sub).toBe(OWNER.sub);
  });

  it('ignores an invalid bearer token', async () => {
    const res = await me(ctx(req('/api/auth/me', { headers: { Authorization: 'Bearer junk' } })));
    expect((await res.json()).user).toBeNull();
  });

  it('ignores an expired bearer token (1 hour lifetime)', async () => {
    const headers = await authHeaders(OWNER);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61 * 60 * 1000);
    const res = await me(ctx(req('/api/auth/me', { headers })));
    expect((await res.json()).user).toBeNull();
  });

  it('reports the feature as disabled', async () => {
    env = makeEnv({ FEATURE_STORED_SHARE_ENABLED: 'false' });
    expect(await (await me(ctx(req('/api/auth/me')))).json()).toEqual({
      user: null,
      featureEnabled: false,
    });
  });

  it('handles OPTIONS and rejects other methods', async () => {
    expect((await me(ctx(req('/api/auth/me', { method: 'OPTIONS' })))).status).toBe(204);
    expect((await me(ctx(req('/api/auth/me', { method: 'POST' })))).status).toBe(405);
  });
});

describe('POST /api/auth/logout', () => {
  it('clears the session cookie', async () => {
    const res = await logout(ctx(req('/api/auth/logout', { method: 'POST' })));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/ost_session=;.*Max-Age=0/);
  });

  it('rejects other methods', async () => {
    expect((await logout(ctx(req('/api/auth/logout')))).status).toBe(405);
  });
});
