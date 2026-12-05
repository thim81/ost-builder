// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { decodeStringFromUrlFragment, parseMarkdownToTree } from '@ost-builder/shared';
import { onRequest as fromJson } from '../../../functions/api/share/json';
import { onRequest as fromMarkdown } from '../../../functions/api/share/markdown';
import { BASE } from './fakes';

const MARKDOWN = '# My Tree\n\n## [Outcome] Outcome A\n';

function decodeFragment(fragment: string) {
  return JSON.parse(decodeStringFromUrlFragment(fragment)!) as { v: number; m: string; n: string };
}

const post = (path: string, init: RequestInit) =>
  new Request(`${BASE}${path}`, { method: 'POST', ...init });

describe('POST /api/share/markdown', () => {
  it('accepts JSON and returns a link that round-trips the markdown', async () => {
    const res = await fromMarkdown({
      request: post('/api/share/markdown', {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ markdown: MARKDOWN, name: 'Named' }),
      }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.name).toBe('Named');
    // The base URL is normalised to have no trailing slash before the fragment.
    expect(body.link).toBe(`${BASE}#${body.fragment}`);
    expect(decodeFragment(body.fragment)).toEqual({ v: 1, m: MARKDOWN.trim(), n: 'Named' });
  });

  it('accepts plain text with name and baseUrl in the query string', async () => {
    const res = await fromMarkdown({
      request: post('/api/share/markdown?name=Q&baseUrl=https://app.example/', {
        headers: { 'content-type': 'text/markdown' },
        body: MARKDOWN,
      }),
    });
    const body = await res.json();
    expect(body.name).toBe('Q');
    expect(body.link.startsWith('https://app.example#')).toBe(true);
  });

  it('strips an existing fragment from baseUrl', async () => {
    const res = await fromMarkdown({
      request: post('/api/share/markdown', {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ markdown: MARKDOWN, baseUrl: 'https://app.example/x/#old' }),
      }),
    });
    const body = await res.json();
    expect(body.link.startsWith('https://app.example/x#')).toBe(true);
    expect(body.link.split('#')).toHaveLength(2);
  });

  it('rejects missing or blank markdown', async () => {
    for (const body of ['', '   ']) {
      const res = await fromMarkdown({ request: post('/api/share/markdown', { body }) });
      expect(res.status).toBe(400);
    }
    const res = await fromMarkdown({
      request: post('/api/share/markdown', {
        headers: { 'content-type': 'application/json' },
        body: '{not json',
      }),
    });
    expect(res.status).toBe(400);
  });

  it('handles OPTIONS with CORS and rejects other methods', async () => {
    const options = await fromMarkdown({
      request: new Request(`${BASE}/api/share/markdown`, { method: 'OPTIONS' }),
    });
    expect(options.status).toBe(204);
    expect(options.headers.get('access-control-allow-origin')).toBe('*');
    const get = await fromMarkdown({ request: new Request(`${BASE}/api/share/markdown`) });
    expect(get.status).toBe(405);
  });
});

describe('POST /api/share/json', () => {
  const jsonReq = (body: unknown) =>
    post('/api/share/json', {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('serializes a tree to markdown and returns a decodable link', async () => {
    const tree = parseMarkdownToTree(MARKDOWN);
    const res = await fromJson({ request: jsonReq({ tree, name: 'From JSON' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.name).toBe('From JSON');
    const decoded = decodeFragment(body.fragment);
    expect(decoded.n).toBe('From JSON');
    expect(decoded.m).toContain('Outcome A');
  });

  it('falls back to the tree name', async () => {
    const tree = { ...parseMarkdownToTree(MARKDOWN), name: 'Tree Name' };
    const body = await (await fromJson({ request: jsonReq({ tree }) })).json();
    expect(body.name).toBe('Tree Name');
  });

  it('repairs parent/child links and rootIds before serializing', async () => {
    const tree = parseMarkdownToTree(
      '# T\n\n## [Outcome] Outcome A\n\n### [Opportunity] Opportunity B\n',
    );
    const cards = Object.values(tree.cards);
    // Drop child links and root ids: normalizeTree should rebuild them.
    const broken = {
      ...tree,
      rootIds: [],
      cards: Object.fromEntries(cards.map((c) => [c.id, { ...c, children: [] }])),
    };
    const body = await (await fromJson({ request: jsonReq({ tree: broken }) })).json();
    const md = decodeFragment(body.fragment).m;
    expect(md).toContain('Outcome A');
    expect(md).toContain('Opportunity B');
  });

  it('rejects missing tree data and invalid JSON', async () => {
    expect((await fromJson({ request: jsonReq({}) })).status).toBe(400);
    expect((await fromJson({ request: jsonReq({ tree: {} }) })).status).toBe(400);
    const bad = await fromJson({ request: post('/api/share/json', { body: '{nope' }) });
    expect(bad.status).toBe(400);
  });

  it('handles OPTIONS and rejects other methods', async () => {
    expect(
      (await fromJson({ request: new Request(`${BASE}/api/share/json`, { method: 'OPTIONS' }) }))
        .status,
    ).toBe(204);
    expect((await fromJson({ request: new Request(`${BASE}/api/share/json`) })).status).toBe(405);
  });
});
