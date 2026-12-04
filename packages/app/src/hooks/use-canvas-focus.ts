import { useEffect, type RefObject } from 'react';
import { computeCardFocusOffset } from '@/lib/fitView';
import { useOSTStore } from '@/store/ostStore';

export interface CanvasFocusRequest {
  cardId: string;
}

export function useCanvasFocus(
  request: CanvasFocusRequest | null | undefined,
  containerRef: RefObject<HTMLDivElement | null>,
  contentRef: RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    if (!request) return;
    let frame = 0;
    let attempts = 0;
    let stableFrames = 0;
    let previous: number[] | null = null;

    const focus = () => {
      const container = containerRef.current;
      const content = contentRef.current;
      if (!container || !content) return;
      const card = [...content.querySelectorAll<HTMLElement>('[data-ost-card-id]')].find(
        (element) => element.dataset.ostCardId === request.cardId,
      );
      const bounds = card?.getBoundingClientRect();
      attempts += 1;

      if (bounds && bounds.width > 0 && bounds.height > 0) {
        const layout = [bounds.left, bounds.top, bounds.width, bounds.height];
        for (let ancestor = card!.parentElement; ancestor; ancestor = ancestor.parentElement) {
          const rect = ancestor.getBoundingClientRect();
          layout.push(rect.left, rect.top, rect.width, rect.height);
          if (ancestor === content) break;
        }
        const settled =
          previous &&
          layout.length === previous.length &&
          layout.every((value, index) => Math.abs(value - previous![index]) < 0.25);
        stableFrames = settled ? stableFrames + 1 : 0;
        previous = layout;
        // Wait for newly revealed branches and card animations before centering once.
        if (stableFrames >= 3 || attempts >= 120) {
          const detailsWidth =
            document.querySelector('[data-ost-card-details]')?.getBoundingClientRect().width ?? 0;
          const state = useOSTStore.getState();
          const offset = computeCardFocusOffset(
            container.getBoundingClientRect(),
            bounds,
            state.canvasState.offset,
            detailsWidth,
          );
          state.setOffset(offset.x, offset.y);
          return;
        }
      }
      if (attempts < 120) frame = requestAnimationFrame(focus);
    };

    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [request, containerRef, contentRef]);
}
