import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useCanvasFocus } from '@/hooks/use-canvas-focus';
import { computeCardFocusOffset } from '@/lib/fitView';
import { useOSTStore } from '@/store/ostStore';

it('centers in the visible strip when a wide outline and the editor leave less than a card width', () => {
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
  expect(
    computeCardFocusOffset(rect(360, 56, 640, 664), rect(900, 600, 320, 160), { x: 0, y: 0 }, 420),
  ).toEqual({ x: -590, y: -292 });
});

it('waits for ancestor layout changes even while the destination initially appears stationary', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const pending = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  let tick = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++nextId, callback);
    return nextId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id));
  useOSTStore.getState().setOffset(0, 0);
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
    if (this.hasAttribute('data-ost-card-id')) {
      const { offset } = useOSTStore.getState().canvasState;
      return rect(900 + offset.x, (tick < 8 ? 600 : 696) + offset.y, 320, 160);
    }
    if (this.hasAttribute('data-opening-branch')) return rect(0, 0, 1000, Math.min(tick, 8) * 20);
    return rect(0, 0, 1000, 700);
  });
  const request = { cardId: 'target' };
  function Harness() {
    const container = useRef<HTMLDivElement>(null);
    const content = useRef<HTMLDivElement>(null);
    useCanvasFocus(request, container, content);
    return (
      <div ref={container}>
        <div ref={content}>
          <div data-opening-branch>
            <div data-ost-card-id="target">Destination</div>
          </div>
        </div>
      </div>
    );
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const advance = async () => {
    tick += 1;
    const callbacks = [...pending.values()];
    pending.clear();
    await act(async () => callbacks.forEach((callback) => callback(tick * 16)));
  };
  try {
    await act(async () => root.render(<Harness />));
    for (let frame = 0; frame < 7; frame++) await advance();
    expect(useOSTStore.getState().canvasState.offset).toEqual({ x: 0, y: 0 });
    for (let frame = 0; frame < 5; frame++) await advance();
    expect(useOSTStore.getState().canvasState.offset).toEqual({ x: -560, y: -426 });
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  }
});
