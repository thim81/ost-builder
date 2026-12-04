import { useRef, useState, useCallback, useEffect } from 'react';
import {
  DndContext,
  DragOverlay,
  useSensor,
  useSensors,
  PointerSensor,
  DragStartEvent,
  DragEndEvent,
} from '@dnd-kit/core';
import { motion } from 'framer-motion';
import { Hand, PanelLeft, ZoomIn, ZoomOut, RotateCcw, Maximize2 } from 'lucide-react';
import { useOSTStore } from '@/store/ostStore';
import { TreeNode } from './TreeNode';
import { OSTCard } from './OSTCard';
import { AddCardButton } from './AddCardButton';
import { LayoutToggleAction } from './header/actions/LayoutToggleAction';
import { TreeLevelsAction } from './header/actions/TreeLevelsAction';
import { SettingsAction } from './header/actions/SettingsAction';
import { ExportAction } from './header/actions/ExportAction';
import { CanvasSyncAction } from './header/actions/CanvasSyncAction';
import { cn } from '@/lib/utils';
import type { OSTCard as OSTCardType } from '@ost-builder/shared';
import { Button } from '@/components/ui/button';
import { computeFitView } from '@/lib/fitView';
import { useCanvasFocus, type CanvasFocusRequest } from '@/hooks/use-canvas-focus';

interface CanvasProps {
  outlineOpen?: boolean;
  onToggleOutline?: () => void;
  focusRequest?: CanvasFocusRequest | null;
}

export function Canvas({ outlineOpen = false, onToggleOutline, focusRequest }: CanvasProps = {}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useCanvasFocus(focusRequest, containerRef, contentRef);
  const { tree, canvasState, setZoom, setOffset, addCard, moveCard, selectCard, layoutDirection } =
    useOSTStore();
  const isHorizontal = layoutDirection === 'horizontal';
  const [dragModeEnabled, setDragModeEnabled] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);
  const isDragModeActive = dragModeEnabled || shiftPressed;
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [activeCard, setActiveCard] = useState<OSTCardType | null>(null);
  const fitInProgressRef = useRef(false);
  const panClickRef = useRef(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Shift') setShiftPressed(true);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift') setShiftPressed(false);
    };
    const handleBlur = () => {
      setShiftPressed(false);
      setIsPanning(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -0.1 : 0.1;
        setZoom(canvasState.zoom + delta);
      } else {
        setOffset(canvasState.offset.x - e.deltaX, canvasState.offset.y - e.deltaY);
      }
    },
    [canvasState, setZoom, setOffset],
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      panClickRef.current = false;
      if (e.button === 1 || (e.button === 0 && (isDragModeActive || e.shiftKey))) {
        e.preventDefault();
        panClickRef.current = true;
        setIsPanning(true);
        setPanStart({ x: e.clientX - canvasState.offset.x, y: e.clientY - canvasState.offset.y });
      }
    },
    [canvasState.offset, isDragModeActive],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (isPanning) {
        setOffset(e.clientX - panStart.x, e.clientY - panStart.y);
      }
    },
    [isPanning, panStart, setOffset],
  );

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
  }, []);

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const card = tree.cards[active.id as string];
    if (card) {
      setActiveCard(card);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCard(null);

    if (over) {
      const droppableId = over.id as string;
      if (droppableId.startsWith('droppable-')) {
        const newParentId = droppableId.replace('droppable-', '');
        if (newParentId !== active.id) {
          moveCard(active.id as string, newParentId);
        }
      }
    }
  };

  const handleCanvasClick = () => {
    if (panClickRef.current) {
      panClickRef.current = false;
      return;
    }
    if (isDragModeActive) return;
    selectCard(null);
  };

  const handleResetView = () => {
    setZoom(1);
    setOffset(0, 0);
  };

  const handleFitToScreen = () => {
    if (!containerRef.current || !contentRef.current) return;
    if (fitInProgressRef.current) return;
    fitInProgressRef.current = true;

    const containerRect = containerRef.current.getBoundingClientRect();
    const contentRect = contentRef.current.getBoundingClientRect();
    const currentState = useOSTStore.getState().canvasState;
    const { zoom, offsetX, offsetY } = computeFitView(
      containerRect,
      contentRect,
      currentState.zoom,
      currentState.offset.x,
      currentState.offset.y,
    );

    setZoom(zoom);
    setOffset(offsetX, offsetY);
    requestAnimationFrame(() => {
      if (!containerRef.current || !contentRef.current) return;
      const nextContainerRect = containerRef.current.getBoundingClientRect();
      const nextContentRect = contentRef.current.getBoundingClientRect();
      const nextState = useOSTStore.getState().canvasState;
      const next = computeFitView(
        nextContainerRect,
        nextContentRect,
        nextState.zoom,
        nextState.offset.x,
        nextState.offset.y,
      );
      setZoom(next.zoom);
      setOffset(next.offsetX, next.offsetY);
      fitInProgressRef.current = false;
    });
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative w-full h-full overflow-hidden canvas-grid',
        isPanning
          ? 'cursor-grabbing'
          : isDragModeActive
            ? 'cursor-grab select-none'
            : 'cursor-default',
      )}
      data-ost-export
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onClick={handleCanvasClick}
    >
      {/* Keep canvas gestures separate from card dragging while the hand tool is active. */}
      {isDragModeActive && <div className="absolute inset-0 z-40" aria-hidden="true" />}

      {onToggleOutline && (
        <div
          className="absolute left-6 top-6 z-50 rounded-lg border border-border bg-card/90 p-1 shadow-lg backdrop-blur-sm"
          data-ost-export-exclude
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', outlineOpen && 'bg-primary/10 text-primary')}
            aria-label="Toggle outline"
            aria-expanded={outlineOpen}
            aria-controls="ost-outline"
            title={outlineOpen ? 'Close outline' : 'Open outline'}
            onClick={onToggleOutline}
          >
            <PanelLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      {/* Canvas navigation controls */}
      <div
        className="absolute bottom-6 left-6 flex items-center gap-2 bg-card/90 backdrop-blur-sm border border-border rounded-lg p-1 shadow-lg z-50"
        data-ost-export-exclude
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => setZoom(canvasState.zoom - 0.1)}
        >
          <ZoomOut className="w-4 h-4" aria-hidden="true" />
        </Button>
        <span className="text-xs font-medium w-12 text-center">
          {Math.round(canvasState.zoom * 100)}%
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => setZoom(canvasState.zoom + 0.1)}
        >
          <ZoomIn className="w-4 h-4" aria-hidden="true" />
        </Button>
        <div className="w-px h-6 bg-border" />
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            'h-8 w-8',
            isDragModeActive && 'bg-primary/10 text-primary hover:bg-primary/20',
          )}
          aria-label="Drag mode"
          aria-pressed={isDragModeActive}
          title="Drag mode (hold Shift for temporary drag)"
          onClick={() => setDragModeEnabled((enabled) => !enabled)}
        >
          <Hand className="w-4 h-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label="Reset view"
          title="Reset zoom and position"
          onClick={handleResetView}
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label="Fit to screen"
          title="Fit to screen"
          onClick={handleFitToScreen}
        >
          <Maximize2 className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      {/* Canvas side controls */}
      <div
        className="absolute top-6 right-6 flex items-center gap-2 bg-card/90 backdrop-blur-sm border border-border rounded-lg p-1 shadow-lg z-50"
        data-ost-export-exclude
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <ExportAction />
        <div className="w-px h-6 bg-border" />
        <CanvasSyncAction />
        <div className="w-px h-6 bg-border" />
        <LayoutToggleAction compact />
        <div className="w-px h-6 bg-border" />
        <TreeLevelsAction />
        <div className="w-px h-6 bg-border" />
        <SettingsAction />
      </div>

      {/* Canvas content */}
      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <motion.div
          data-ost-export-content
          className="absolute inset-0 flex justify-center pt-16"
          style={{
            transform: `translate(${canvasState.offset.x}px, ${canvasState.offset.y}px) scale(${canvasState.zoom})`,
            transformOrigin: '50% 0',
          }}
        >
          <div ref={contentRef} data-ost-export-bounds className="flex flex-col items-center gap-6">
            {/* Add new root outcome button */}
            {tree.rootIds.length > 0 && (
              <div className="mt-2">
                <AddCardButton type="outcome" onClick={() => addCard('outcome', null)} size="md" />
              </div>
            )}

            {/* Root nodes */}
            {tree.rootIds.length === 0 ? (
              <div className="flex flex-col items-center gap-4 mt-32">
                <p className="text-muted-foreground text-lg">Start by adding an Outcome</p>
                <AddCardButton type="outcome" onClick={() => addCard('outcome', null)} size="md" />
              </div>
            ) : (
              <div className={cn('flex gap-16', isHorizontal && 'flex-col')}>
                {tree.rootIds.map((rootId) => (
                  <TreeNode key={rootId} cardId={rootId} />
                ))}
              </div>
            )}
          </div>
        </motion.div>

        {/* Drag overlay */}
        <DragOverlay dropAnimation={null}>
          {activeCard && <OSTCard card={activeCard} isDragging />}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
