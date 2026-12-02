import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addNode,
  createTree,
  isLossyRewrite,
  loadTree,
  renderTree,
  updateNode,
} from './treeOps.js';
import { buildServer } from './server/index.js';

const reload = (loaded: ReturnType<typeof loadTree>) => loadTree(renderTree(loaded));
const cardByTitle = (loaded: ReturnType<typeof loadTree>, title: string) =>
  Object.values(loaded.tree.cards).find((c) => c.title === title);
const fresh = () => loadTree(createTree({ name: 'T', outcome: 'Goal' }));

describe('metrics: negative numbers survive a round trip', () => {
  it('keeps negative and decimal metrics', () => {
    const loaded = loadTree(
      createTree({ name: 'T', outcome: 'Goal', metrics: { start: -5, current: -2.5, target: 10 } }),
    );
    expect(cardByTitle(loaded, 'Goal')?.metrics).toEqual({ start: -5, current: -2.5, target: 10 });
  });
});

describe('edits keep content outside the tree', () => {
  let dir: string;
  let client: Client;
  const file = () => path.join(dir, 'tree.md');

  const canonical = `# My tree

Intro paragraph about this tree.

## [Outcome] Goal
Goal description

### [Opportunity] Opp
`;
  const messy = `${canonical}###### Side note heading
Text under the note heading

# Another top-level heading
Appendix text
`;

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ost-rt-'));
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await buildServer().connect(st);
    client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(ct);
  });

  afterEach(async () => {
    await client.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const addOpp = async () => {
    const res = (await client.callTool({
      name: 'ost_add_node',
      arguments: { file: file(), type: 'opportunity', title: 'Second opp', parent: 'Goal' },
    })) as { content: { text: string }[] };
    return JSON.parse(res.content[0].text);
  };

  it('keeps the title and intro text before the first card', async () => {
    fs.writeFileSync(file(), canonical);
    await addOpp();
    const after = fs.readFileSync(file(), 'utf8');
    expect(
      after.startsWith('# My tree\n\nIntro paragraph about this tree.\n\n## [Outcome] Goal'),
    ).toBe(true);
    expect(after).toContain('### [Opportunity] Second opp');
  });

  it('does not create a backup or warning when nothing would be lost', async () => {
    fs.writeFileSync(file(), canonical);
    const result = await addOpp();
    expect(result.backup).toBeNull();
    expect(result.warning).toBeUndefined();
    expect(fs.readdirSync(dir)).toEqual(['tree.md']);
  });

  it('backs up the original and warns when content cannot be kept', async () => {
    fs.writeFileSync(file(), messy);
    const result = await addOpp();

    expect(result.warning).toMatch(/not part of the tree/);
    expect(result.backup).toBe(`${file()}.bak`);
    expect(fs.readFileSync(result.backup, 'utf8')).toBe(messy);
    // Intro text is still kept in the edited file itself
    expect(fs.readFileSync(file(), 'utf8')).toContain('Intro paragraph about this tree.');
  });

  it('does not overwrite an earlier backup', async () => {
    fs.writeFileSync(file(), messy);
    fs.writeFileSync(`${file()}.bak`, 'older backup');
    const result = await addOpp();
    expect(fs.readFileSync(`${file()}.bak`, 'utf8')).toBe('older backup');
    expect(result.backup).not.toBe(`${file()}.bak`);
    expect(fs.readFileSync(result.backup, 'utf8')).toBe(messy);
  });

  it('detects lossy content', () => {
    expect(isLossyRewrite(canonical)).toBe(false);
    expect(isLossyRewrite(messy)).toBe(true);
    expect(isLossyRewrite('## [Outcome] A\n\nText\n\n### [Opportunity] B\n')).toBe(false);
  });
});

describe('descriptions are never silently altered', () => {
  it('rejects metric-looking lines on add and update', () => {
    const loaded = fresh();
    expect(() =>
      addNode(loaded.tree, {
        type: 'opportunity',
        title: 'Opp',
        parent: 'Goal',
        description: 'Note\n- target: 5',
      }),
    ).toThrow(/metrics/i);
    expect(() => updateNode(loaded.tree, 'Goal', { description: '- Current: 3' })).toThrow(
      /metrics/i,
    );
    expect(Object.keys(loaded.tree.cards)).toHaveLength(1);
  });

  it('still allows ordinary bullet lists and mentions of targets', () => {
    const loaded = fresh();
    addNode(loaded.tree, {
      type: 'opportunity',
      title: 'Opp',
      parent: 'Goal',
      description: '- first point\n- the target: users\nGrow the target market',
    });
    expect(cardByTitle(reload(loaded), 'Opp')?.description).toBe(
      '- first point\n- the target: users\nGrow the target market',
    );
  });

  it('keeps real metrics on outcomes', () => {
    const loaded = loadTree(
      createTree({ name: 'T', outcome: 'Goal', metrics: { start: 1, current: 2, target: 3 } }),
    );
    expect(cardByTitle(reload(loaded), 'Goal')?.metrics).toEqual({
      start: 1,
      current: 2,
      target: 3,
    });
  });
});

describe('titles are never silently reinterpreted', () => {
  it.each(['Ship @done', 'Ship @next', 'Ship @AT-RISK', 'Fix {#abc} bug'])(
    'rejects "%s"',
    (title) => {
      const loaded = fresh();
      expect(() => addNode(loaded.tree, { type: 'opportunity', title, parent: 'Goal' })).toThrow();
      expect(() => updateNode(loaded.tree, 'Goal', { title })).toThrow();
    },
  );

  it('allows status words that are not a trailing tag, and keeps them as written', () => {
    const loaded = fresh();
    addNode(loaded.tree, { type: 'opportunity', title: 'Ship @done items', parent: 'Goal' });
    addNode(loaded.tree, { type: 'opportunity', title: 'Email me@next.com', parent: 'Goal' });
    const again = reload(loaded);
    expect(cardByTitle(again, 'Ship @done items')?.status).toBe('none');
    expect(cardByTitle(again, 'Email me@next.com')).toBeDefined();
  });

  it('sets the status through the status field instead', () => {
    const loaded = fresh();
    addNode(loaded.tree, { type: 'opportunity', title: 'Ship', parent: 'Goal', status: 'done' });
    expect(cardByTitle(reload(loaded), 'Ship')?.status).toBe('done');
  });
});
