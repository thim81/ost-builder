import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OSTBuilder } from '@/components/ost/OSTBuilder';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/toaster';
import { useOSTStore } from '@/store/ostStore';

const markdown = `# Outline
## [Outcome] Goal
## > [Outcome] Sub-goal
### [Opportunity] A
### > [Opportunity] Nested A
#### [Solution] S
##### [Experiment] E
### [Opportunity] B
#### [Solution] Other solution
## [Outcome] Another goal
`;

let container: HTMLDivElement;
let root: Root;
let originalWidth: PropertyDescriptor;
let originalClipboard: PropertyDescriptor | undefined;
const nav = () => document.querySelector<HTMLElement>('[aria-label="OST outline"]');
const card = (title: string) =>
  Object.values(useOSTStore.getState().tree.cards).find((card) => card.title === title)!;
const outlineButton = (title: string) =>
  [...nav()!.querySelectorAll<HTMLButtonElement>('[data-outline-card-id]')].find(
    (button) => button.textContent === title,
  )!;
const labelledButton = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
async function click(element: HTMLElement) {
  expect(element).not.toBeNull();
  await act(async () => element.click());
}
async function render() {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <TooltipProvider>
          <MotionConfig transition={{ duration: 0 }}>
            <OSTBuilder />
            <Toaster />
          </MotionConfig>
        </TooltipProvider>
      </MemoryRouter>,
    ),
  );
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  originalWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth')!;
  originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  useOSTStore.getState().setMarkdown(markdown);
  useOSTStore.getState().setOffset(0, 0);
  useOSTStore.getState().setZoom(1);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('fetch', async (input: string) => {
    if (input !== '/api/auth/me') throw new Error(`Unexpected request: ${input}`);
    return new Response(JSON.stringify({ user: null, featureEnabled: false }));
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  Object.defineProperty(window, 'innerWidth', originalWidth);
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

it('toggles a complete hierarchy including nested cards and multiple roots', async () => {
  await render();
  expect(nav()).toBeNull();
  await click(labelledButton('Toggle outline'));
  expect(
    [...nav()!.querySelectorAll('[data-outline-card-id]')].map((row) => row.textContent),
  ).toEqual(['Goal', 'Sub-goal', 'A', 'Nested A', 'S', 'E', 'B', 'Other solution', 'Another goal']);
  await click(labelledButton('Close outline'));
  expect(nav()).toBeNull();
});

it('reveals only the destination ancestors and opens the existing editor', async () => {
  useOSTStore
    .getState()
    .setCollapsedCards([card('Goal').id, card('A').id, card('S').id, card('B').id]);
  await render();
  await click(labelledButton('Toggle outline'));
  await click(outlineButton('E'));
  expect(useOSTStore.getState().selectedCardId).toBe(card('E').id);
  expect(useOSTStore.getState().collapsedCardIds).toEqual([card('B').id]);
  expect(useOSTStore.getState().markdown).toBe(markdown);
  expect(document.querySelector<HTMLInputElement>('#title')?.value).toBe('E');
  expect(outlineButton('E').getAttribute('aria-current')).toBe('true');
});

it('keeps outline disclosure independent and reveals a card selected on the canvas', async () => {
  await render();
  await click(labelledButton('Toggle outline'));
  await click(labelledButton('Collapse A in outline'));
  expect(outlineButton('E')).toBeUndefined();
  expect(useOSTStore.getState().collapsedCardIds).toEqual([]);
  await act(async () => useOSTStore.getState().selectCard(card('E').id));
  expect(outlineButton('E').getAttribute('aria-current')).toBe('true');
});

it('centers a destination beside the editor, preserves zoom, and recenters repeated clicks', async () => {
  const destinationId = card('E').id;
  const rect = (left: number, top: number, width: number, height: number): DOMRect => ({
    left,
    top,
    width,
    height,
    x: left,
    y: top,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.hasAttribute('data-ost-export')) return rect(100, 50, 1000, 700);
    if (this.hasAttribute('data-ost-card-details')) return rect(680, 50, 420, 700);
    if (this.getAttribute('data-ost-card-id') === destinationId) {
      const { offset } = useOSTStore.getState().canvasState;
      return rect(900 + offset.x, 600 + offset.y, 480, 240);
    }
    return rect(0, 0, 0, 0);
  });
  useOSTStore.getState().setZoom(1.5);
  useOSTStore.getState().setOffset(80, -20);
  useOSTStore.getState().setCollapsedCards([card('Goal').id]);
  await render();
  await click(labelledButton('Toggle outline'));
  await click(outlineButton('E'));
  await act(async () => {
    await vi.waitFor(() =>
      expect(useOSTStore.getState().canvasState.offset).toEqual({ x: -750, y: -320 }),
    );
  });
  expect(useOSTStore.getState().canvasState.zoom).toBe(1.5);
  await act(async () => useOSTStore.getState().setOffset(0, 0));
  await click(outlineButton('E'));
  await act(async () => {
    await vi.waitFor(() =>
      expect(useOSTStore.getState().canvasState.offset).toEqual({ x: -750, y: -320 }),
    );
  });
});

it('shows an empty state without inventing outline cards', async () => {
  useOSTStore.getState().setMarkdown('# Empty');
  await render();
  await click(labelledButton('Toggle outline'));
  expect(nav()!.textContent).toContain('No cards yet');
  expect(nav()!.querySelectorAll('[data-outline-card-id]')).toHaveLength(0);
});

it('uses a mobile drawer and closes it after navigating', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  await render();
  await click(labelledButton('Toggle outline'));
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  await click(outlineButton('E'));
  expect(nav()).toBeNull();
  expect(document.querySelector<HTMLInputElement>('#title')?.value).toBe('E');
});

it('resizes from the right edge and retains the chosen width when reopened', async () => {
  await render();
  await click(labelledButton('Toggle outline'));
  const panel = () => document.querySelector<HTMLElement>('[aria-label="Outline panel"]')!;
  const handle = document.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize outline"]',
  )!;
  expect(handle).not.toBeNull();
  const initialWidth = panel().style.width;
  Object.defineProperty(handle, 'setPointerCapture', { value: () => {} });
  const pointer = async (type: string, clientX: number) => {
    await act(async () =>
      handle.dispatchEvent(
        Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX }), {
          pointerId: 1,
        }),
      ),
    );
  };
  await pointer('pointerdown', 360);
  await pointer('pointermove', 500);
  await pointer('pointerup', 500);
  expect(parseFloat(panel().style.width)).toBe(parseFloat(initialWidth) + 140);
  const resizedWidth = panel().style.width;
  await pointer('pointermove', 700);
  expect(panel().style.width).toBe(resizedWidth);
  await click(labelledButton('Close outline'));
  await click(labelledButton('Toggle outline'));
  expect(panel().style.width).toBe(resizedWidth);
});

it('supports keyboard resizing, clamps the width, and resets on double-click', async () => {
  await render();
  await click(labelledButton('Toggle outline'));
  const handle = document.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize outline"]',
  )!;
  expect(handle).not.toBeNull();
  const width = () => Number(handle.getAttribute('aria-valuenow'));
  const initialWidth = width();
  const key = async (key: string) => {
    await act(async () =>
      handle.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key })),
    );
  };
  await key('ArrowRight');
  expect(width()).toBe(initialWidth + 16);
  await key('Home');
  await key('ArrowLeft');
  expect(width()).toBe(Number(handle.getAttribute('aria-valuemin')));
  await key('End');
  await key('ArrowRight');
  expect(width()).toBe(Number(handle.getAttribute('aria-valuemax')));
  await act(async () => handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  expect(width()).toBe(initialWidth);
});

it('bounds the outline width after the viewport narrows', async () => {
  await render();
  await click(labelledButton('Toggle outline'));
  const handle = document.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize outline"]',
  )!;
  expect(handle).not.toBeNull();
  await act(async () =>
    handle.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'End' })),
  );
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
  await act(async () => window.dispatchEvent(new Event('resize')));
  expect(Number(handle.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(480);
});

it('resizes card details from the left edge and retains the width across selection and closing', async () => {
  await render();
  await act(async () => useOSTStore.getState().selectCard(card('Goal').id));
  const panel = () => document.querySelector<HTMLElement>('[data-ost-card-details]');
  expect(panel()!.style.width).toBe('420px');
  const handle = document.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize card details"]',
  )!;
  expect(handle).not.toBeNull();
  Object.defineProperty(handle, 'setPointerCapture', { value: () => {} });
  const pointer = async (type: string, clientX: number) => {
    await act(async () =>
      handle.dispatchEvent(
        Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX }), {
          pointerId: 1,
        }),
      ),
    );
  };
  await pointer('pointerdown', 600);
  await pointer('pointermove', 480);
  await pointer('pointerup', 480);
  expect(panel()!.style.width).toBe('540px');
  await pointer('pointermove', 300);
  expect(panel()!.style.width).toBe('540px');
  await act(async () => useOSTStore.getState().selectCard(card('E').id));
  expect(panel()!.style.width).toBe('540px');
  await click(labelledButton('Close card details'));
  expect(panel()).toBeNull();
  await act(async () => useOSTStore.getState().selectCard(card('Goal').id));
  expect(panel()!.style.width).toBe('540px');
});

it('supports keyboard resizing and default reset for card details', async () => {
  await render();
  await act(async () => useOSTStore.getState().selectCard(card('Goal').id));
  const handle = document.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize card details"]',
  )!;
  expect(handle).not.toBeNull();
  const width = () => Number(handle.getAttribute('aria-valuenow'));
  const key = async (key: string) => {
    await act(async () =>
      handle.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key })),
    );
  };
  await key('ArrowLeft');
  expect(width()).toBe(436);
  await key('ArrowRight');
  expect(width()).toBe(420);
  await key('Home');
  await key('ArrowRight');
  expect(width()).toBe(Number(handle.getAttribute('aria-valuemin')));
  await key('End');
  await key('ArrowLeft');
  expect(width()).toBe(Number(handle.getAttribute('aria-valuemax')));
  await act(async () => handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  expect(width()).toBe(420);
});

it('bounds card details when the viewport narrows', async () => {
  await render();
  await act(async () => useOSTStore.getState().selectCard(card('Goal').id));
  const handle = document.querySelector<HTMLElement>(
    '[role="separator"][aria-label="Resize card details"]',
  )!;
  expect(handle).not.toBeNull();
  await act(async () =>
    handle.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'End' })),
  );
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 800 });
  await act(async () => window.dispatchEvent(new Event('resize')));
  expect(Number(handle.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(480);
});

it('keeps the existing full-width mobile editor without a desktop resize handle', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  await render();
  await act(async () => useOSTStore.getState().selectCard(card('Goal').id));
  expect(document.querySelector('[data-ost-card-details]')).not.toBeNull();
  expect(document.querySelector('[role="separator"][aria-label="Resize card details"]')).toBeNull();
});

it('copies every outline title in order with indentation, including collapsed branches', async () => {
  let clipboardText = '';
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        clipboardText = text;
      },
    },
  });
  useOSTStore.getState().setCollapsedCards([card('Goal').id]);
  await render();
  await click(labelledButton('Toggle outline'));
  await click(labelledButton('Collapse A in outline'));
  await click(labelledButton('Copy outline'));
  expect(clipboardText).toBe(`- Goal
  - Sub-goal
    - A
      - Nested A
        - S
          - E
    - B
      - Other solution
- Another goal`);
  expect(useOSTStore.getState().markdown).toBe(markdown);
  expect(useOSTStore.getState().collapsedCardIds).toEqual([card('Goal').id]);
});

it('disables outline copying when there are no cards', async () => {
  useOSTStore.getState().setMarkdown('# Empty');
  await render();
  await click(labelledButton('Toggle outline'));
  const copy = labelledButton('Copy outline');
  expect(copy).not.toBeNull();
  expect(copy.disabled).toBe(true);
});

it('reports a clipboard failure and leaves the copy action available to retry', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async () => {
        throw new Error('Clipboard blocked');
      },
    },
  });
  await render();
  await click(labelledButton('Toggle outline'));
  await click(labelledButton('Copy outline'));
  expect(document.body.textContent).toContain('Could not copy outline');
  expect(labelledButton('Copy outline').disabled).toBe(false);
});
