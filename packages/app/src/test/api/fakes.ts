import { createCliBearerToken } from '../../../functions/_auth';
import type { EnvBindings, SessionUser } from '../../../functions/_env';
import type { ShareRow } from '../../../functions/_storedShare';

export const SECRET = 'test-secret';
export const BASE = 'https://ost.test';

export const OWNER: SessionUser = { sub: 'github:owner', provider: 'github', name: 'Owner' };
export const OTHER: SessionUser = { sub: 'github:other', provider: 'github', name: 'Other' };

export class FakeKV {
  store = new Map<string, string>();
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async put(key: string, value: string) {
    this.store.set(key, value);
  }
  async delete(key: string) {
    this.store.delete(key);
  }
}

/**
 * Minimal in-memory stand-in for the D1 queries used by functions/_storedShare.ts
 * and the store endpoints. Unknown SQL throws so a changed query is noticed.
 */
export class FakeD1 {
  rows = new Map<string, ShareRow>();

  prepare(sql: string) {
    const q = sql.replace(/\s+/g, ' ').trim();
    return {
      bind: (...args: unknown[]) => ({
        first: async () => this.run(q, args, 'first'),
        all: async () => ({ results: this.run(q, args, 'all') as ShareRow[] }),
        run: async () => this.run(q, args, 'run'),
      }),
      first: async () => this.run(q, [], 'first'),
      all: async () => ({ results: this.run(q, [], 'all') as ShareRow[] }),
      run: async () => this.run(q, [], 'run'),
    };
  }

  private run(q: string, a: unknown[], mode: 'first' | 'all' | 'run'): unknown {
    if (/^CREATE (TABLE|INDEX)/.test(q)) return {};

    if (q.startsWith('SELECT id FROM shares WHERE id = ?')) {
      return this.rows.has(a[0] as string) ? { id: a[0] } : null;
    }
    if (q.startsWith('SELECT * FROM shares WHERE id = ?')) {
      const row = this.rows.get(a[0] as string);
      return row ? { ...row } : null;
    }
    if (q.startsWith('SELECT COUNT(*)')) {
      const count = [...this.rows.values()].filter(
        (r) => r.owner_sub === a[0] && !r.deleted_at,
      ).length;
      return { count };
    }
    if (
      q.startsWith('SELECT id, owner_sub') ||
      q.startsWith('SELECT * FROM shares WHERE owner_sub')
    ) {
      const [owner, limit, offset] = a as [string, number, number];
      return [...this.rows.values()]
        .filter((r) => r.owner_sub === owner && !r.deleted_at)
        .sort((x, y) => y.updated_at - x.updated_at)
        .slice(offset, offset + limit)
        .map((r) => ({ ...r }));
    }
    if (q.startsWith('INSERT INTO shares')) {
      const [
        id,
        owner_sub,
        provider,
        name,
        visibility,
        kv_key,
        created_at,
        updated_at,
        expires_at,
      ] = a as [
        string,
        string,
        string,
        string | null,
        ShareRow['visibility'],
        string,
        number,
        number,
        number,
      ];
      this.rows.set(id, {
        id,
        owner_sub,
        provider,
        name,
        visibility,
        kv_key,
        created_at,
        updated_at,
        expires_at,
        deleted_at: null,
      });
      return {};
    }
    if (q.startsWith('UPDATE shares SET name = ?')) {
      const [name, visibility, kv_key, updated_at, expires_at, id] = a as [
        string | null,
        ShareRow['visibility'],
        string,
        number,
        number,
        string,
      ];
      const row = this.rows.get(id);
      if (row && !row.deleted_at)
        Object.assign(row, { name, visibility, kv_key, updated_at, expires_at });
      return {};
    }
    if (q.startsWith('UPDATE shares SET visibility = ?')) {
      const [visibility, updated_at, id] = a as [ShareRow['visibility'], number, string];
      const row = this.rows.get(id);
      if (row && !row.deleted_at) Object.assign(row, { visibility, updated_at });
      return {};
    }
    if (q.startsWith('UPDATE shares SET expires_at = ?')) {
      const [expires_at, updated_at, id] = a as [number, number, string];
      const row = this.rows.get(id);
      if (row && !row.deleted_at) Object.assign(row, { expires_at, updated_at });
      return {};
    }
    if (q.startsWith('DELETE FROM shares WHERE id = ?')) {
      this.rows.delete(a[0] as string);
      return {};
    }
    void mode;
    throw new Error(`FakeD1: unhandled SQL: ${q}`);
  }
}

export type TestEnv = EnvBindings & {
  SHARE_KV: FakeKV & KVNamespace;
  SHARE_DB: FakeD1 & D1Database;
};

export function makeEnv(overrides: Partial<EnvBindings> = {}): TestEnv {
  return {
    SHARE_KV: new FakeKV(),
    SHARE_DB: new FakeD1(),
    AUTH_SESSION_SECRET: SECRET,
    GITHUB_CLIENT_ID: 'id',
    GITHUB_CLIENT_SECRET: 'secret',
    ...overrides,
  } as unknown as TestEnv;
}

export async function authHeaders(user: SessionUser): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${await createCliBearerToken(user, SECRET)}` };
}

const DAY = 24 * 60 * 60 * 1000;

/** Seed a share row + its KV payload directly (so we can create already-expired shares). */
export async function seedShare(
  env: TestEnv,
  opts: {
    id: string;
    owner?: SessionUser;
    visibility?: 'public' | 'private';
    expiresInMs?: number;
    deleted?: boolean;
    withPayload?: boolean;
    markdown?: string;
  },
): Promise<void> {
  const now = Date.now();
  const kvKey = `share:${opts.id}:v1`;
  env.SHARE_DB.rows.set(opts.id, {
    id: opts.id,
    owner_sub: (opts.owner ?? OWNER).sub,
    provider: 'github',
    name: 'Seeded tree',
    visibility: opts.visibility ?? 'public',
    kv_key: kvKey,
    created_at: now - 40 * DAY,
    updated_at: now - 40 * DAY,
    expires_at: now + (opts.expiresInMs ?? 10 * DAY),
    deleted_at: opts.deleted ? now - DAY : null,
  });
  if (opts.withPayload !== false) {
    env.SHARE_KV.store.set(
      kvKey,
      JSON.stringify({
        markdown: opts.markdown ?? '# Seeded tree\n\n- Outcome',
        revision: 1,
        updatedAt: now,
      }),
    );
  }
}

export function req(
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
): Request {
  return new Request(`${BASE}${path}`, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}
