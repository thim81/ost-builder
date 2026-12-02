import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useOSTStore } from '@/store/ostStore';
import { listLocalSnapshots } from '@/lib/localSnapshots';
import { ostTools, registerOstTools } from '@/lib/webmcp';
import * as confirm from '@/lib/webmcpConfirm';

const MD = `# T

## [Outcome] Goal
### [Opportunity] Opp A
#### [Solution] Sol
### [Opportunity] Opp B
`;

const find = (title: string) => {
  const card = Object.values(useOSTStore.getState().tree.cards).find((c) => c.title === title);
  if (!card) throw new Error(`card not found: ${title}`);
  return card;
};

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const tool = ostTools.find((t) => t.name === name);
  if (!tool) throw new Error(`unknown tool ${name}`);
  const result = await tool.execute(args);
  return JSON.parse(result.content[0].text) as Record<string, unknown>;
};

const answerConfirmation = (result: confirm.ConfirmationResult) =>
  vi.spyOn(confirm, 'requestConfirmation').mockResolvedValue(result);

beforeEach(() => {
  localStorage.clear();
  useOSTStore.getState().setMarkdown(MD);
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (document as unknown as { modelContext?: unknown }).modelContext;
});

describe('registerOstTools', () => {
  it('is a no-op when WebMCP is unavailable', () => {
    expect(() => registerOstTools()()).not.toThrow();
  });

  it('registers every tool and unregisters by aborting the signal', () => {
    const registerTool = vi.fn();
    (document as unknown as { modelContext: unknown }).modelContext = { registerTool };

    const cleanup = registerOstTools();
    expect(registerTool).toHaveBeenCalledTimes(ostTools.length);

    const signal = registerTool.mock.calls[0][1].signal as AbortSignal;
    expect(signal.aborted).toBe(false);
    cleanup();
    expect(signal.aborted).toBe(true);
  });

  it('swallows registration errors', () => {
    (document as unknown as { modelContext: unknown }).modelContext = {
      registerTool: () => {
        throw new Error('nope');
      },
    };
    expect(() => registerOstTools()).not.toThrow();
  });
});

describe('read tools', () => {
  it('get_tree returns markdown and serialisable cards', async () => {
    const res = await call('get_tree');
    expect(res.ok).toBe(true);
    expect(res.markdown).toContain('Opp A');
    expect((res.cards as unknown[]).length).toBe(4);
  });
});

describe('write tools', () => {
  it('add_card adds under a valid parent without opening the editor', async () => {
    const res = await call('add_card', {
      type: 'opportunity',
      parentId: find('Goal').id,
      title: 'Opp C',
      status: 'at-risk',
    });
    expect(res.ok).toBe(true);
    expect(find('Opp C').parentId).toBe(find('Goal').id);
    expect(find('Opp C').status).toBe('at-risk');
    expect(useOSTStore.getState().editingCardId).toBeNull();
  });

  it('add_card allows top-level cards of any type', async () => {
    const res = await call('add_card', { type: 'opportunity', parentId: null, title: 'Loose' });
    expect(res.ok).toBe(true);
    expect(find('Loose').parentId).toBeNull();
  });

  it('add_card rejects illegal nesting and unknown types', async () => {
    expect((await call('add_card', { type: 'solution', parentId: find('Goal').id })).ok).toBe(
      false,
    );
    expect((await call('add_card', { type: 'bogus' })).ok).toBe(false);
  });

  it('update_card validates and applies changes', async () => {
    const id = find('Opp A').id;
    expect((await call('update_card', { id, title: 'Renamed', status: 'done' })).ok).toBe(true);
    expect(find('Renamed').status).toBe('done');
    expect((await call('update_card', { id, status: 'nope' })).ok).toBe(false);
    expect((await call('update_card', { id: 'missing', title: 'x' })).ok).toBe(false);
  });

  it('move_card reports rejected moves', async () => {
    const ok = await call('move_card', { cardId: find('Sol').id, newParentId: find('Opp B').id });
    expect(ok.ok).toBe(true);
    expect(find('Sol').parentId).toBe(find('Opp B').id);

    const bad = await call('move_card', { cardId: find('Opp A').id, newParentId: find('Sol').id });
    expect(bad.ok).toBe(false);
  });
});

describe('destructive tools', () => {
  it('delete_card removes the subtree and saves a backup when confirmed', async () => {
    answerConfirmation('confirmed');
    const res = await call('delete_card', { id: find('Opp A').id });
    expect(res).toMatchObject({ ok: true, deleted: 2 });
    expect(useOSTStore.getState().markdown).not.toContain('Opp A');

    const backups = listLocalSnapshots();
    expect(backups).toHaveLength(1);
    expect(backups[0].markdown).toContain('Opp A');
  });

  it.each(['declined', 'busy', 'unavailable'] as const)(
    'delete_card changes nothing when confirmation is %s',
    async (result) => {
      answerConfirmation(result);
      const res = await call('delete_card', { id: find('Opp A').id });
      expect(res.ok).toBe(false);
      expect(find('Opp A')).toBeDefined();
      expect(listLocalSnapshots()).toHaveLength(0);
    },
  );

  it('delete_card mentions nested cards in the confirmation', async () => {
    const spy = answerConfirmation('declined');
    await call('delete_card', { id: find('Opp A').id });
    expect(spy.mock.calls[0][0].description).toContain('1 nested card');
  });

  it('set_markdown replaces the tree and saves a backup when confirmed', async () => {
    answerConfirmation('confirmed');
    const res = await call('set_markdown', { markdown: '# New\n\n## [Outcome] Fresh\n' });
    expect(res).toMatchObject({ ok: true, cards: 1 });
    expect(find('Fresh')).toBeDefined();
    expect(listLocalSnapshots()[0].markdown).toContain('Opp A');
  });

  it('set_markdown leaves the tree alone when declined or invalid', async () => {
    const spy = answerConfirmation('declined');
    expect((await call('set_markdown', { markdown: '# New\n\n## [Outcome] Fresh\n' })).ok).toBe(
      false,
    );
    expect(find('Opp A')).toBeDefined();

    spy.mockClear();
    expect((await call('set_markdown', { markdown: '   ' })).ok).toBe(false);
    expect((await call('set_markdown', { markdown: '# Only a title\n' })).ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('confirmation bridge', () => {
  it('fails closed without a mounted dialog', async () => {
    expect(await confirm.requestConfirmation({ title: 't', description: 'd' })).toBe(
      'unavailable',
    );
  });

  it('resolves with the dialog answer and rejects concurrent requests as busy', async () => {
    let shown: Parameters<Parameters<typeof confirm.subscribeToConfirmations>[0]>[0] = null;
    const unsubscribe = confirm.subscribeToConfirmations((p) => {
      shown = p;
    });

    const first = confirm.requestConfirmation({ title: 'a', description: 'b' });
    expect(await confirm.requestConfirmation({ title: 'c', description: 'd' })).toBe('busy');
    (shown as NonNullable<typeof shown>).resolve('confirmed');
    expect(await first).toBe('confirmed');

    unsubscribe();
  });
});
