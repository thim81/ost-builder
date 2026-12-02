import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getMappedId, loadMapping, upsertMappedId } from './mapping.js';
import { clearSession, loadSession, saveSession } from './session.js';
import { resolveApiBase } from '../http/client.js';

let dir: string;
const originalXdg = process.env.XDG_CONFIG_HOME;
const originalApiBase = process.env.OST_API_BASE;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ost-cli-'));
  process.env.XDG_CONFIG_HOME = dir;
  delete process.env.OST_API_BASE;
});

afterEach(() => {
  if (originalXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = originalXdg;
  if (originalApiBase === undefined) delete process.env.OST_API_BASE;
  else process.env.OST_API_BASE = originalApiBase;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('file mapping (.ost-library.json)', () => {
  it('starts empty when no mapping file exists', () => {
    expect(loadMapping(dir)).toEqual({ version: 1, baseUrl: '', files: {} });
    expect(getMappedId(dir, 'tree.md')).toBeNull();
  });

  it('stores and returns the id for a file, resolving relative paths against the cwd', () => {
    upsertMappedId(dir, 'https://api.example.com', 'tree.md', { id: 'abc', lastUploadedAt: 1 });
    expect(getMappedId(dir, 'tree.md')).toBe('abc');
    expect(getMappedId(dir, path.join(dir, 'tree.md'))).toBe('abc');
    expect(getMappedId(dir, 'other.md')).toBeNull();
  });

  it('updates an existing entry instead of duplicating it', () => {
    upsertMappedId(dir, 'https://api.example.com', 'tree.md', { id: 'abc', lastUploadedAt: 1 });
    upsertMappedId(dir, 'https://api.example.com', 'tree.md', { id: 'def', lastUploadedAt: 2 });
    expect(Object.keys(loadMapping(dir).files)).toHaveLength(1);
    expect(getMappedId(dir, 'tree.md')).toBe('def');
  });

  it('ignores a corrupted or wrong-version mapping file', () => {
    fs.writeFileSync(path.join(dir, '.ost-library.json'), '{not json');
    expect(loadMapping(dir).files).toEqual({});
    fs.writeFileSync(
      path.join(dir, '.ost-library.json'),
      JSON.stringify({ version: 2, files: {} }),
    );
    expect(loadMapping(dir).files).toEqual({});
  });
});

describe('session storage', () => {
  it('returns null without a session and after clearing', () => {
    expect(loadSession()).toBeNull();
    saveSession({ apiBase: 'https://a.example', accessToken: 't', savedAt: 1 });
    expect(loadSession()?.accessToken).toBe('t');
    clearSession();
    expect(loadSession()).toBeNull();
  });

  it('treats a session without token or apiBase, or invalid JSON, as logged out', () => {
    const file = path.join(dir, 'ost-builder', 'cli-session.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ apiBase: 'https://a.example' }));
    expect(loadSession()).toBeNull();
    fs.writeFileSync(file, 'garbage');
    expect(loadSession()).toBeNull();
  });
});

describe('resolveApiBase', () => {
  it('prefers explicit > OST_API_BASE > session > default, without trailing slash', () => {
    expect(resolveApiBase()).toBe('https://ost-builder.trinixlabs.dev');

    saveSession({ apiBase: 'https://session.example/', accessToken: 't', savedAt: 1 });
    expect(resolveApiBase()).toBe('https://session.example');

    process.env.OST_API_BASE = 'https://env.example/';
    expect(resolveApiBase()).toBe('https://env.example');

    expect(resolveApiBase('https://explicit.example/')).toBe('https://explicit.example');
  });
});
