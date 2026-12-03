import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildServer } from './index.js';

type CallResult = { isError?: boolean; content: { type: string; text: string }[] };

let dir: string;
let client: Client;
const originalXdg = process.env.XDG_CONFIG_HOME;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ost-mcp-'));
  process.env.XDG_CONFIG_HOME = path.join(dir, 'config'); // no session => logged out
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await buildServer().connect(serverTransport);
  client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(clientTransport);
});

afterEach(async () => {
  await client.close();
  if (originalXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = originalXdg;
  fs.rmSync(dir, { recursive: true, force: true });
});

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const result = (await client.callTool({ name, arguments: args })) as CallResult;
  const raw = result.content[0].text;
  let data: any = raw;
  try {
    data = JSON.parse(raw);
  } catch {
    // plain-text error message
  }
  return { isError: !!result.isError, data };
};

describe('tool registration', () => {
  it('registers all local and library tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'ost_add_node',
      'ost_create_tree',
      'ost_delete_node',
      'ost_get_tree',
      'ost_library_download',
      'ost_library_list',
      'ost_library_set_access',
      'ost_library_upload',
      'ost_move_node',
      'ost_share_link',
      'ost_update_node',
      'ost_validate_tree',
    ]);
  });

  it('marks read-only and destructive tools through annotations', async () => {
    const { tools } = await client.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(byName.ost_get_tree.annotations?.readOnlyHint).toBe(true);
    expect(byName.ost_validate_tree.annotations?.readOnlyHint).toBe(true);
    expect(byName.ost_delete_node.annotations?.destructiveHint).toBe(true);
  });
});

describe('local tools on a file', () => {
  const file = () => path.join(dir, 'tree.md');

  it('creates, edits and validates a tree in place', async () => {
    const created = await call('ost_create_tree', {
      name: 'Growth',
      outcome: 'Grow MAU',
      file: file(),
    });
    expect(created.data.saved).toBe(file());

    await call('ost_add_node', {
      file: file(),
      type: 'opportunity',
      title: 'Users churn',
      parent: 'Grow MAU',
    });
    await call('ost_add_node', {
      file: file(),
      type: 'opportunity',
      title: 'Confusing onboarding',
      parent: 'Grow MAU > Users churn',
    });
    const added = await call('ost_add_node', {
      file: file(),
      type: 'solution',
      title: 'Guided tour',
      parent: 'Grow MAU > Users churn > Confusing onboarding',
    });
    expect(added.isError).toBe(false);

    const markdown = fs.readFileSync(file(), 'utf8');
    expect(markdown).toMatch(/^### \[Opportunity\] Users churn$/m);
    expect(markdown).toMatch(/^### > \[Opportunity\] Confusing onboarding$/m);
    expect(markdown).toMatch(/^#### \[Solution\] Guided tour$/m);

    const tree = await call('ost_get_tree', { file: file() });
    expect(tree.data.counts).toMatchObject({ outcome: 1, opportunity: 2, solution: 1 });

    const validation = await call('ost_validate_tree', { file: file() });
    expect(validation.data.valid).toBe(true);
  });

  it('updates, moves and deletes nodes', async () => {
    await call('ost_create_tree', { name: 'T', outcome: 'Goal', file: file() });
    await call('ost_add_node', { file: file(), type: 'opportunity', title: 'A', parent: 'Goal' });
    await call('ost_add_node', { file: file(), type: 'opportunity', title: 'B', parent: 'Goal' });

    await call('ost_update_node', { file: file(), node: 'A', title: 'A renamed', status: 'next' });
    expect(fs.readFileSync(file(), 'utf8')).toContain('### [Opportunity] A renamed @next');

    await call('ost_move_node', { file: file(), node: 'B', newParent: 'A renamed' });
    expect(fs.readFileSync(file(), 'utf8')).toMatch(/^### > \[Opportunity\] B$/m);

    const deleted = await call('ost_delete_node', { file: file(), node: 'A renamed' });
    expect(deleted.data.deleted.nodesRemoved).toBe(2);
    expect(fs.readFileSync(file(), 'utf8')).not.toContain('A renamed');
  });

  it('refuses to overwrite an existing file unless overwrite is set', async () => {
    await call('ost_create_tree', { name: 'T', outcome: 'One', file: file() });
    const again = await call('ost_create_tree', { name: 'T', outcome: 'Two', file: file() });
    expect(again.isError).toBe(true);
    expect(again.data).toMatch(/overwrite/);
    expect(fs.readFileSync(file(), 'utf8')).toContain('One');

    const forced = await call('ost_create_tree', {
      name: 'T',
      outcome: 'Two',
      file: file(),
      overwrite: true,
    });
    expect(forced.isError).toBe(false);
    expect(fs.readFileSync(file(), 'utf8')).toContain('Two');
  });

  it('only touches markdown files and reports missing files', async () => {
    const notMarkdown = await call('ost_create_tree', {
      name: 'T',
      outcome: 'X',
      file: path.join(dir, 'x.txt'),
    });
    expect(notMarkdown.isError).toBe(true);
    expect(notMarkdown.data).toMatch(/only \.md/);
    expect(fs.existsSync(path.join(dir, 'x.txt'))).toBe(false);

    const missing = await call('ost_get_tree', { file: path.join(dir, 'missing.md') });
    expect(missing.isError).toBe(true);
    expect(missing.data).toMatch(/not found/i);
  });

  it('turns invalid edits into tool errors without changing the file', async () => {
    await call('ost_create_tree', { name: 'T', outcome: 'Goal', file: file() });
    const before = fs.readFileSync(file(), 'utf8');
    const bad = await call('ost_add_node', {
      file: file(),
      type: 'solution',
      title: 'S',
      parent: 'Goal',
    });
    expect(bad.isError).toBe(true);
    expect(fs.readFileSync(file(), 'utf8')).toBe(before);
  });
});

describe('inline markdown mode', () => {
  const md = '# T\n\n## [Outcome] Goal\n';

  it('returns the updated markdown instead of saving', async () => {
    const res = await call('ost_add_node', {
      markdown: md,
      type: 'opportunity',
      title: 'Opp',
      parent: 'Goal',
    });
    expect(res.data.saved).toBeNull();
    expect(res.data.markdown).toContain('### [Opportunity] Opp');
  });

  it('rejects giving both file and markdown, or neither', async () => {
    const both = await call('ost_get_tree', { file: path.join(dir, 'a.md'), markdown: md });
    expect(both.isError).toBe(true);
    const neither = await call('ost_get_tree', {});
    expect(neither.isError).toBe(true);
  });
});

describe('ost_share_link', () => {
  it('builds a link that decodes back to the markdown', async () => {
    const md = '# T\n\n## [Outcome] Goal\n';
    const res = await call('ost_share_link', {
      markdown: md,
      shareBase: 'https://example.com/app',
    });
    expect(res.data.link.startsWith('https://example.com/app/#')).toBe(true);
    const { decodeMarkdownFromUrlFragment } = await import('@ost-builder/shared');
    const decoded = decodeMarkdownFromUrlFragment(res.data.link.split('#')[1]);
    expect(decoded?.markdown).toBe(md);
    expect(decoded?.name).toBe('T');
  });
});

describe('library tools without a login', () => {
  it.each([
    ['ost_library_list', {}],
    ['ost_library_download', { idOrUrl: 'abc' }],
    ['ost_library_upload', { file: 'tree.md' }],
    ['ost_library_set_access', { idOrFile: 'abc', access: 'only-me' }],
  ])('%s explains how to log in', async (name, args) => {
    const res = await call(name, args as Record<string, unknown>);
    expect(res.isError).toBe(true);
    expect(res.data).toMatch(/auth login github/);
  });
});
