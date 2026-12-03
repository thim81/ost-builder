import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DndContext } from '@dnd-kit/core';
import { MotionConfig } from 'framer-motion';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TreeNode } from '@/components/ost/TreeNode';
import { useOSTStore } from '@/store/ostStore';

let container: HTMLDivElement;
let root: Root;
let narrow = false;

function rect(x = 0, y = 0, width = 0, height = 0): DOMRect {
  const bounds = { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height };
  return { ...bounds, toJSON: () => bounds };
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  narrow = false;
  useOSTStore.getState().setZoom(1);
  useOSTStore.getState().setLayoutDirection('vertical');
  useOSTStore.getState().setMarkdown(`## [Outcome] Goal
### [Opportunity] A
#### [Solution] A1
#### [Solution] A2
### [Opportunity] B
#### [Solution] B1
#### [Solution] B2`);

  // jsdom has no layout or ResizeObserver. Supply the wide and narrow branch geometry;
  // keep the actual tree, collapse actions, and animation lifecycle intact.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const zoom = useOSTStore.getState().canvasState.zoom;
    const screenRect = (x: number, y: number, width: number, height: number) =>
      rect(100 + x * zoom, 50 + y * zoom, width * zoom, height * zoom);
    if (this.classList.contains('flex-nowrap')) {
      return screenRect(0, 0, narrow ? 800 : 2000, 200);
    }
    if (this.parentElement?.classList.contains('flex-nowrap')) {
      const first = this === this.parentElement.firstElementChild;
      return narrow
        ? screenRect(first ? 0 : 416, 0, 384, 200)
        : screenRect(first ? 0 : 1232, 0, first ? 1200 : 736, 200);
    }
    if (this.classList.contains('pl-4')) return screenRect(0, 0, 800, 800);
    if (this.parentElement?.classList.contains('pl-4')) {
      const first = this === this.parentElement.children[1];
      return screenRect(0, first ? 0 : 432, 800, first ? 400 : 200);
    }
    return rect();
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () {
    if (this.classList.contains('flex-nowrap')) return narrow ? 800 : 2000;
    if (this.classList.contains('pl-4')) return 800;
    return 0;
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

it('remeasures the connector when a branch reopens with narrower descendants', async () => {
  const tree = useOSTStore.getState().tree;
  const rootId = tree.rootIds[0];
  const childIds = tree.cards[rootId].children;
  await act(async () =>
    root.render(
      <DndContext>
        <MotionConfig transition={{ duration: 0 }}>
          <TreeNode cardId={rootId} />
        </MotionConfig>
      </DndContext>,
    ),
  );
  const connector = () =>
    [...container.querySelectorAll<HTMLDivElement>('.bg-connector')].find(
      (element) => element.classList.contains('absolute') && element.classList.contains('h-0.5'),
    );
  expect(connector()?.style.width).toBe('1000px');
  const oldLine = connector()!;

  await act(async () => useOSTStore.getState().setCollapsedCards([rootId]));
  await act(async () => {
    await vi.waitFor(() => expect(oldLine.isConnected).toBe(false));
  });
  narrow = true;
  await act(async () => useOSTStore.getState().setCollapsedCards(childIds));

  expect(connector()?.style.width).toBe('416px');
});

it.each([
  ['horizontal', 0.5],
  ['horizontal', 1.5],
  ['vertical', 0.5],
  ['vertical', 1.5],
] as const)('keeps %s connectors aligned when measured again at %s zoom', async (layout, zoom) => {
  useOSTStore.getState().setLayoutDirection(layout);
  useOSTStore.getState().setZoom(zoom);
  const rootId = useOSTStore.getState().tree.rootIds[0];
  await act(async () =>
    root.render(
      <DndContext>
        <MotionConfig transition={{ duration: 0 }}>
          <TreeNode cardId={rootId} />
        </MotionConfig>
      </DndContext>,
    ),
  );
  // Editing or saving Markdown remeasures the mounted tree at its current zoom.
  await act(async () => useOSTStore.getState().setMarkdown(useOSTStore.getState().markdown));
  const connector = [...container.querySelectorAll<HTMLDivElement>('.bg-connector')].find(
    (element) => element.classList.contains('absolute'),
  )!;
  if (layout === 'horizontal') {
    expect(connector.style.top).toBe('200px');
    expect(connector.style.height).toBe('332px');
  } else {
    expect(connector.style.width).toBe('1000px');
  }
});
