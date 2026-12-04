import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Canvas } from '@/components/ost/Canvas';
import { useOSTStore } from '@/store/ostStore';

let container: HTMLDivElement;
let root: Root;
const canvas = () => container.querySelector<HTMLDivElement>('[data-ost-export]')!;
const toggle = () => container.querySelector<HTMLButtonElement>('[aria-label="Drag mode"]')!;
const pressed = () => toggle().getAttribute('aria-pressed');

async function shift(type: 'keydown' | 'keyup') {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent(type, { key: 'Shift', shiftKey: type === 'keydown' }));
  });
}

async function drag(target: HTMLElement) {
  await act(async () => {
    target.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }),
    );
  });
  await act(async () => {
    canvas().dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, clientX: 160, clientY: 130 }),
    );
  });
  await act(async () => {
    canvas().dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
}

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  useOSTStore.getState().setMarkdown('# Panning\n## [Outcome] Goal');
  useOSTStore.getState().setOffset(0, 0);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (input: string) => {
    if (input !== '/api/auth/me') throw new Error(`Unexpected request: ${input}`);
    return new Response(JSON.stringify({ user: null, featureEnabled: false }));
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Canvas />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

it('toggles primary-button canvas dragging without changing the selected card', async () => {
  expect(toggle()).not.toBeNull();
  const cardId = useOSTStore.getState().tree.rootIds[0];
  await act(async () => useOSTStore.getState().selectCard(cardId));
  await act(async () => toggle().click());
  expect(pressed()).toBe('true');
  expect(canvas().classList.contains('cursor-grab')).toBe(true);
  await drag(canvas());
  expect(useOSTStore.getState().canvasState.offset).toEqual({ x: 60, y: 30 });
  await act(async () => canvas().click());
  expect(useOSTStore.getState().selectedCardId).toBe(cardId);
  await act(async () => toggle().click());
  expect(pressed()).toBe('false');
  await drag(canvas());
  expect(useOSTStore.getState().canvasState.offset).toEqual({ x: 60, y: 30 });
});

it('activates while Shift is held and keeps a toggled mode active after Shift is released', async () => {
  await shift('keydown');
  expect(pressed()).toBe('true');
  await drag(canvas());
  expect(useOSTStore.getState().canvasState.offset).toEqual({ x: 60, y: 30 });
  await shift('keyup');
  expect(pressed()).toBe('false');
  await act(async () => toggle().click());
  await shift('keydown');
  await shift('keyup');
  expect(pressed()).toBe('true');
});

it('keeps toolbar interactions from starting a canvas drag', async () => {
  await act(async () => toggle().click());
  await drag(toggle());
  expect(useOSTStore.getState().canvasState.offset).toEqual({ x: 0, y: 0 });
});

it('clears temporary Shift mode when the window loses focus', async () => {
  await shift('keydown');
  await act(async () => window.dispatchEvent(new Event('blur')));
  expect(pressed()).toBe('false');
  await drag(canvas());
  expect(useOSTStore.getState().canvasState.offset).toEqual({ x: 0, y: 0 });
});
