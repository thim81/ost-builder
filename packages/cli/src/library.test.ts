import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  extractTreeName,
  getAuthenticatedSession,
  mapAccessInput,
  parseShareId,
  sanitizeFileName,
} from './library.js';
import { saveSession } from './config/session.js';

describe('parseShareId', () => {
  it('extracts the id from a share URL', () => {
    expect(parseShareId('https://ost-builder.trinixlabs.dev/s/abc123')).toBe('abc123');
    expect(parseShareId('https://example.com/s/abc123?x=1#frag')).toBe('abc123');
  });

  it('returns a bare id unchanged, and URLs without /s/ as given', () => {
    expect(parseShareId('abc123')).toBe('abc123');
    expect(parseShareId('https://example.com/other')).toBe('https://example.com/other');
  });
});

describe('mapAccessInput', () => {
  it('maps CLI access names to visibility', () => {
    expect(mapAccessInput('only-me')).toBe('private');
    expect(mapAccessInput('anyone-with-link')).toBe('public');
  });

  it('returns null for unknown or missing values', () => {
    expect(mapAccessInput('everyone')).toBeNull();
    expect(mapAccessInput(undefined)).toBeNull();
    expect(mapAccessInput(true)).toBeNull();
    expect(mapAccessInput('')).toBeNull();
  });
});

describe('sanitizeFileName', () => {
  it('removes characters that are invalid in file names and collapses whitespace', () => {
    expect(sanitizeFileName('My: tree/v2?  final')).toBe('My treev2 final');
  });

  it('falls back to "ost" when nothing is left', () => {
    expect(sanitizeFileName('')).toBe('ost');
    expect(sanitizeFileName('///')).toBe('ost');
  });
});

describe('extractTreeName', () => {
  it('reads the H1 title', () => {
    expect(extractTreeName('# Growth plan\n\n## [Outcome] X')).toBe('Growth plan');
  });

  it('falls back to the default name without an H1 or with an empty one', () => {
    expect(extractTreeName('## [Outcome] X')).toBe('My Opportunity Solution Tree');
    expect(extractTreeName('# \n')).toBe('My Opportunity Solution Tree');
  });
});

describe('getAuthenticatedSession', () => {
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

  it('throws a helpful error when not logged in', () => {
    expect(() => getAuthenticatedSession()).toThrow(/auth login github/);
  });

  it('returns the api base of the saved session', () => {
    saveSession({ apiBase: 'https://api.example.com/', accessToken: 't', savedAt: 1 });
    expect(getAuthenticatedSession()).toEqual({ apiBase: 'https://api.example.com' });
  });
});
