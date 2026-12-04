import { useMemo, useRef, useLayoutEffect, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ALLOWED_CHILD_TYPES } from '@ost-builder/shared';
import type { OSTCard } from '@ost-builder/shared';
import { useOSTStore } from '@/store/ostStore';
import { OSTCard as OSTCardComponent } from './OSTCard';
import { AddCardButton } from './AddCardButton';
import type { CSSProperties } from 'react';

interface TreeNodeProps {
  cardId: string;
  depth?: number;
}

export function TreeNode({ cardId, depth = 0 }: TreeNodeProps) {
  const {
    tree,
    addCard,
    layoutDirection,
    experimentLayout,
    collapsedCardIds,
    toggleCollapsedCard,
  } = useOSTStore();
  const card = tree.cards[cardId];
  const isCollapsed = collapsedCardIds.includes(cardId);
  const isHorizontal = layoutDirection === 'horizontal';

  const { setNodeRef, isOver } = useDroppable({
    id: `droppable-${cardId}`,
    data: { cardId, type: card?.type },
  });

  const children = useMemo(() => {
    if (!card) return [];
    return card.children.map((id) => tree.cards[id]).filter(Boolean) as OSTCard[];
  }, [card, tree.cards]);

  const lineContainerRef = useRef<HTMLDivElement>(null);
  const firstChildRef = useRef<HTMLDivElement>(null);
  const lastChildRef = useRef<HTMLDivElement>(null);
  const [lineStyle, setLineStyle] = useState<CSSProperties>({});
  const verticalListRef = useRef<HTMLDivElement>(null);
  const firstVerticalRef = useRef<HTMLDivElement>(null);
  const lastVerticalRef = useRef<HTMLDivElement>(null);
  const [verticalLineStyle, setVerticalLineStyle] = useState<CSSProperties>({});

  useLayoutEffect(() => {
    // Collapsing unmounts the measured elements. Reconnect to their replacements on expansion.
    if (isCollapsed) return;
    if (children.length < 2) {
      setLineStyle({});
      setVerticalLineStyle({});
      return;
    }

    const measureHorizontal = () => {
      if (!lineContainerRef.current || !firstChildRef.current || !lastChildRef.current) return;
      const rowRect = lineContainerRef.current.getBoundingClientRect();
      // DOM rectangles include canvas zoom; connector styles use unscaled layout pixels.
      const scale =
        lineContainerRef.current.offsetWidth > 0 && rowRect.width > 0
          ? rowRect.width / lineContainerRef.current.offsetWidth
          : 1;
      const firstRect = firstChildRef.current.getBoundingClientRect();
      const lastRect = lastChildRef.current.getBoundingClientRect();
      const left = (firstRect.left - rowRect.left + firstRect.width / 2) / scale;
      const right = (lastRect.left - rowRect.left + lastRect.width / 2) / scale;
      const width = Math.max(0, right - left);
      const padding = 5;
      setLineStyle({
        left: Math.max(0, left - padding),
        width: width + padding * 2,
      });
    };

    const measureVertical = () => {
      if (!verticalListRef.current || !firstVerticalRef.current || !lastVerticalRef.current) {
        return;
      }
      const listRect = verticalListRef.current.getBoundingClientRect();
      const scale =
        verticalListRef.current.offsetWidth > 0 && listRect.width > 0
          ? listRect.width / verticalListRef.current.offsetWidth
          : 1;
      const firstRect = firstVerticalRef.current.getBoundingClientRect();
      const lastRect = lastVerticalRef.current.getBoundingClientRect();
      const top = (firstRect.top - listRect.top + firstRect.height / 2) / scale;
      const bottom = (lastRect.top - listRect.top + lastRect.height / 2) / scale;
      const height = Math.max(0, bottom - top);
      setVerticalLineStyle({
        top,
        height,
      });
    };

    measureHorizontal();
    measureVertical();

    const observer = new ResizeObserver(() => {
      measureHorizontal();
      measureVertical();
    });
    if (lineContainerRef.current) observer.observe(lineContainerRef.current);
    if (firstChildRef.current) observer.observe(firstChildRef.current);
    if (lastChildRef.current) observer.observe(lastChildRef.current);
    if (verticalListRef.current) observer.observe(verticalListRef.current);
    if (firstVerticalRef.current) observer.observe(firstVerticalRef.current);
    if (lastVerticalRef.current) observer.observe(lastVerticalRef.current);

    return () => observer.disconnect();
  }, [children, isCollapsed, layoutDirection, experimentLayout]);

  if (!card) return null;

  const childTypes = ALLOWED_CHILD_TYPES[card.type];
  const canAddChildren = childTypes.length > 0;
  const isExperimentParent = card.type === 'solution';
  const useHorizontalExperiments = isExperimentParent && experimentLayout === 'horizontal';
  const useVerticalExperiments = isExperimentParent && experimentLayout === 'vertical';

  // One + button for the next level down; sub-levels are added from the card menu
  const childType = childTypes[0];
  const addButtons = (
    <AddCardButton type={childType} onClick={() => addCard(childType, card.id)} size="sm" />
  );

  return (
    <div className={cn('flex items-center', isHorizontal ? 'flex-row' : 'flex-col')}>
      {/* Card */}
      <div className="relative">
        <OSTCardComponent card={card} />

        {/* Collapse button */}
        {children.length > 0 && (
          <button
            onClick={() => toggleCollapsedCard(cardId)}
            className={cn(
              'absolute w-8 h-8 bg-card border border-border rounded-full flex items-center justify-center shadow-sm hover:bg-muted transition-colors z-10',
              isHorizontal
                ? '-right-4 top-1/2 -translate-y-1/2'
                : '-bottom-4 left-1/2 -translate-x-1/2',
            )}
          >
            {isCollapsed ? (
              <span className="text-xs font-semibold text-muted-foreground">{children.length}</span>
            ) : (
              <>
                {isHorizontal ? (
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-muted-foreground" />
                )}
              </>
            )}
          </button>
        )}
      </div>

      {/* Connector line and children */}
      <AnimatePresence>
        {!isCollapsed && (children.length > 0 || canAddChildren) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className={cn('flex items-center', isHorizontal ? 'flex-row' : 'flex-col')}
          >
            {isHorizontal ? (
              <>
                {/* Horizontal connector */}
                <div className="h-0.5 w-8 bg-connector" />

                {/* Add buttons column */}
                {canAddChildren && (
                  <div
                    ref={setNodeRef}
                    className={cn(
                      'flex flex-col items-center gap-2 p-2 rounded-lg transition-colors',
                      isOver && 'bg-primary/10 ring-2 ring-primary/30',
                    )}
                  >
                    {addButtons}
                  </div>
                )}

                {/* Children container */}
                {children.length > 0 &&
                  (useHorizontalExperiments ? (
                    <>
                      <div className="relative flex justify-center">
                        <div className="relative inline-flex flex-col items-center px-4">
                          {children.length > 1 && (
                            <div
                              className="absolute top-0 h-0.5 bg-connector"
                              style={{
                                ...lineStyle,
                                left:
                                  typeof lineStyle.left === 'number'
                                    ? lineStyle.left + 22
                                    : lineStyle.left,
                                width:
                                  typeof lineStyle.width === 'number'
                                    ? lineStyle.width - 10
                                    : lineStyle.width,
                              }}
                            />
                          )}
                          <div ref={lineContainerRef} className="flex flex-nowrap gap-8 pt-4">
                            {children.map((child, index) => (
                              <div
                                key={child.id}
                                ref={
                                  index === 0
                                    ? firstChildRef
                                    : index === children.length - 1
                                      ? lastChildRef
                                      : undefined
                                }
                                className="flex flex-col items-center"
                              >
                                {children.length > 1 && (
                                  <div className="w-0.5 h-4 bg-connector -mt-4" />
                                )}
                                <TreeNode cardId={child.id} depth={depth + 1} />
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : useVerticalExperiments ? (
                    <div ref={verticalListRef} className="relative flex flex-col gap-6 pl-4">
                      {children.length > 1 && (
                        <div
                          className="absolute left-0 w-0.5 bg-connector"
                          style={verticalLineStyle}
                        />
                      )}
                      {children.map((child, index) => (
                        <div
                          key={child.id}
                          ref={
                            index === 0
                              ? firstVerticalRef
                              : index === children.length - 1
                                ? lastVerticalRef
                                : undefined
                          }
                          className="flex items-center"
                        >
                          <div className="h-0.5 w-4 bg-connector -ml-4" />
                          <TreeNode cardId={child.id} depth={depth + 1} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div ref={verticalListRef} className="relative flex flex-col gap-8 pl-4">
                      {children.length > 1 && (
                        <div
                          className="absolute left-0 w-0.5 bg-connector"
                          style={verticalLineStyle}
                        />
                      )}
                      {children.map((child, index) => (
                        <div
                          key={child.id}
                          ref={
                            index === 0
                              ? firstVerticalRef
                              : index === children.length - 1
                                ? lastVerticalRef
                                : undefined
                          }
                          className="flex items-center"
                        >
                          <div className="h-0.5 w-4 bg-connector -ml-4" />
                          <TreeNode cardId={child.id} depth={depth + 1} />
                        </div>
                      ))}
                    </div>
                  ))}
              </>
            ) : (
              <>
                {/* Vertical connector */}
                <div className="w-0.5 h-8 bg-connector" />

                {/* Add buttons row */}
                {canAddChildren && (
                  <div
                    ref={setNodeRef}
                    className={cn(
                      'flex items-center gap-2 p-2 rounded-lg transition-colors',
                      isOver && 'bg-primary/10 ring-2 ring-primary/30',
                    )}
                  >
                    {addButtons}
                  </div>
                )}

                {/* Children container */}
                {children.length > 0 &&
                  (useHorizontalExperiments ? (
                    <>
                      <div className="relative flex justify-center">
                        <div className="relative inline-flex flex-col items-center px-4">
                          {children.length > 1 && (
                            <div
                              className="absolute top-0 h-0.5 bg-connector"
                              style={{
                                ...lineStyle,
                                left:
                                  typeof lineStyle.left === 'number'
                                    ? lineStyle.left + 22
                                    : lineStyle.left,
                                width:
                                  typeof lineStyle.width === 'number'
                                    ? lineStyle.width - 10
                                    : lineStyle.width,
                              }}
                            />
                          )}
                          <div ref={lineContainerRef} className="flex flex-nowrap gap-8 pt-4">
                            {children.map((child, index) => (
                              <div
                                key={child.id}
                                ref={
                                  index === 0
                                    ? firstChildRef
                                    : index === children.length - 1
                                      ? lastChildRef
                                      : undefined
                                }
                                className="flex flex-col items-center"
                              >
                                {children.length > 1 && (
                                  <div className="w-0.5 h-4 bg-connector -mt-4" />
                                )}
                                <TreeNode cardId={child.id} depth={depth + 1} />
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : useVerticalExperiments ? (
                    <div className="relative flex flex-col items-center gap-6 pt-4">
                      {children.length > 1 && (
                        <div className="absolute top-4 bottom-4 w-0.5 bg-connector" />
                      )}
                      {children.map((child) => (
                        <div key={child.id} className="flex flex-col items-center">
                          <TreeNode cardId={child.id} depth={depth + 1} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      {/* Horizontal connector for multiple children */}
                      <div className="relative flex justify-center">
                        <div className="relative inline-flex flex-col items-center px-4">
                          {children.length > 1 && (
                            <div
                              className="absolute top-0 h-0.5 bg-connector"
                              style={{
                                ...lineStyle,
                                left:
                                  typeof lineStyle.left === 'number'
                                    ? lineStyle.left + 22
                                    : lineStyle.left,
                                width:
                                  typeof lineStyle.width === 'number'
                                    ? lineStyle.width - 10
                                    : lineStyle.width,
                              }}
                            />
                          )}
                          <div ref={lineContainerRef} className="flex flex-nowrap gap-8 pt-4">
                            {children.map((child, index) => (
                              <div
                                key={child.id}
                                ref={
                                  index === 0
                                    ? firstChildRef
                                    : index === children.length - 1
                                      ? lastChildRef
                                      : undefined
                                }
                                className="flex flex-col items-center"
                              >
                                {/* Vertical connector from horizontal line */}
                                {children.length > 1 && (
                                  <div className="w-0.5 h-4 bg-connector -mt-4" />
                                )}
                                <TreeNode cardId={child.id} depth={depth + 1} />
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  ))}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
