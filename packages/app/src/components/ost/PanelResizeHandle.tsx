import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface PanelResizeHandleProps {
  edge: 'left' | 'right';
  label: string;
  controls: string;
  width: number;
  minWidth: number;
  maxWidth: number;
  defaultWidth: number;
  onResize: (width: number) => void;
}

export function PanelResizeHandle({
  edge,
  label,
  controls,
  width,
  minWidth,
  maxWidth,
  defaultWidth,
  onResize,
}: PanelResizeHandleProps) {
  const [resizing, setResizing] = useState(false);
  const start = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  const direction = edge === 'right' ? 1 : -1;
  const resizeTo = (value: number) => onResize(Math.max(minWidth, Math.min(maxWidth, value)));
  const stop = () => {
    start.current = null;
    setResizing(false);
  };

  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-controls={controls}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={width}
      aria-valuetext={`${width} pixels`}
      tabIndex={0}
      title="Drag to resize. Double-click to reset. Use arrow keys when focused."
      className={cn(
        'group absolute inset-y-0 z-[65] w-2 cursor-col-resize touch-none hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:outline-none',
        edge === 'right' ? '-right-1' : '-left-1',
        resizing && 'bg-primary/10',
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        start.current = { pointerId: event.pointerId, x: event.clientX, width };
        event.currentTarget.setPointerCapture(event.pointerId);
        setResizing(true);
      }}
      onPointerMove={(event) => {
        const origin = start.current;
        if (origin?.pointerId === event.pointerId)
          resizeTo(origin.width + direction * (event.clientX - origin.x));
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={() => resizeTo(defaultWidth)}
      onKeyDown={(event) => {
        let next: number;
        switch (event.key) {
          case 'ArrowLeft':
            next = width - direction * 16;
            break;
          case 'ArrowRight':
            next = width + direction * 16;
            break;
          case 'Home':
            next = minWidth;
            break;
          case 'End':
            next = maxWidth;
            break;
          default:
            return;
        }
        event.preventDefault();
        resizeTo(next);
      }}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute left-1/2 top-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/30 group-hover:bg-primary group-focus-visible:bg-primary',
          resizing && 'bg-primary',
        )}
      />
    </div>
  );
}
