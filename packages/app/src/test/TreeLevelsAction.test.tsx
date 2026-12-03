import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasSyncAction } from '@/components/ost/header/actions/CanvasSyncAction';
import { TreeLevelsAction } from '@/components/ost/header/actions/TreeLevelsAction';
import { setActiveLocalSnapshotSourceKey, upsertShareSnapshot } from '@/lib/localSnapshots';
import { useOSTStore } from '@/store/ostStore';

const markdown = `# Toolbar levels
## [Outcome] Goal
### [Opportunity] A
### > [Opportunity] Nested A
#### [Solution] Solution A
### [Opportunity] B
#### [Solution] Solution B
`;

let container: HTMLDivElement;
let root: Root;

const button = () => container.querySelector('button')!;
const openMenu = async () => {
  await act(async () => {
    button().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
};
const choose = async (label: string) => {
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find(
    (element) => element.textContent === label,
  );
  if (!item) throw new Error(`Missing menu option: ${label}`);
  await act(async () => item.click());
};

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  useOSTStore.getState().setMarkdown(markdown);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<TreeLevelsAction />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

describe('tree levels toolbar action', () => {
  it('lists actual depths and applies a checked cutoff without changing the source or viewport', async () => {
    expect(button().textContent).toBe('All');
    await openMenu();
    expect(
      [...document.querySelectorAll('[role="menuitemradio"]')].map((item) => item.textContent),
    ).toEqual([
      '1 · Root outcomes',
      '2 · Opportunities',
      '3 · Opportunities, solutions',
      '4 · Solutions',
      'All levels',
    ]);
    const before = useOSTStore.getState();
    await choose('2 · Opportunities');
    expect(button().textContent).toBe('2');
    const state = useOSTStore.getState();
    expect(state.collapsedCardIds.map((id) => state.tree.cards[id].title).sort()).toEqual([
      'A',
      'B',
    ]);
    expect(state.markdown).toBe(markdown);
    expect(state.canvasState).toBe(before.canvasState);
    await openMenu();
    expect(document.querySelector('[role="menuitemradio"][aria-checked="true"]')?.textContent).toBe(
      '2 · Opportunities',
    );
  });

  it('reflects manual branch changes and lets All clear every collapse flag', async () => {
    await openMenu();
    await choose('2 · Opportunities');
    await act(async () => {
      const state = useOSTStore.getState();
      const b = Object.values(state.tree.cards).find((card) => card.title === 'B')!;
      state.toggleCollapsedCard(b.id);
    });
    expect(button().textContent).toBe('Custom');
    await openMenu();
    expect(document.querySelector('[role="menuitemradio"][aria-checked="true"]')).toBeNull();
    await choose('All levels');
    expect(useOSTStore.getState().collapsedCardIds).toEqual([]);
    expect(button().textContent).toBe('All');
  });

  it('recognizes a cutoff restored from a shared tree', async () => {
    await openMenu();
    await choose('3 · Opportunities, solutions');
    const link = useOSTStore.getState().getShareLink();
    await act(async () => useOSTStore.getState().setMarkdown('## [Outcome] Other'));
    expect(button().textContent).toBe('All');
    await act(async () => {
      expect(useOSTStore.getState().loadFromShareLink(link)).toBe(true);
    });
    expect(button().textContent).toBe('3');
  });

  it('disables the control for an empty tree', async () => {
    await act(async () => useOSTStore.getState().setMarkdown('# Empty'));
    expect(button().disabled).toBe(true);
  });

  it('marks the cloud copy as outdated when a cutoff changes but the collapse count stays the same', async () => {
    await act(async () =>
      useOSTStore.getState().setMarkdown('# Chain\n## Goal\n### A\n#### Solution'),
    );
    await openMenu();
    await choose('1 · Root outcomes');
    const payload = useOSTStore.getState().getSharePayload();
    upsertShareSnapshot('cloud:test-tree', 'share-cloud', payload);
    setActiveLocalSnapshotSourceKey('cloud:test-tree');
    localStorage.setItem('ost:feature:cloud-share', '1');
    vi.stubGlobal('fetch', async (input: string) => {
      const response =
        input === '/api/auth/me'
          ? { featureEnabled: true, user: { sub: 'test-user', provider: 'github' } }
          : input === '/api/share/store/test-tree'
            ? {
                ...payload,
                id: 'test-tree',
                visibility: 'public',
                expiresAt: 9999999999999,
                createdAt: 1,
                updatedAt: 1,
                isOwner: true,
              }
            : null;
      if (!response) throw new Error(`Unexpected request: ${input}`);
      return new Response(JSON.stringify(response));
    });
    await act(async () =>
      root.render(
        <>
          <TreeLevelsAction />
          <CanvasSyncAction />
        </>,
      ),
    );
    const syncButton = container.querySelector<HTMLButtonElement>('[aria-label="Sync to cloud"]')!;
    expect(syncButton.title).toBe('In sync with cloud');
    await openMenu();
    await choose('2 · Opportunities');
    expect(useOSTStore.getState().collapsedCardIds).toHaveLength(1);
    expect(syncButton.title).toBe('Local changes not synced');
  });
});
