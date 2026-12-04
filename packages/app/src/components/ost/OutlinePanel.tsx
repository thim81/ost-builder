import { useEffect, useState } from 'react';
import {
  Beaker,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Lightbulb,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import type { CardType, OSTTree } from '@ost-builder/shared';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';
import { toast } from '@/components/ui/use-toast';
import { useOSTStore } from '@/store/ostStore';
import { PanelResizeHandle } from './PanelResizeHandle';

const typeIcons = {
  outcome: Target,
  opportunity: Lightbulb,
  solution: TrendingUp,
  experiment: Beaker,
};
const DEFAULT_WIDTH = 360;
const MIN_WIDTH = 240;

function maximumOutlineWidth() {
  return Math.max(
    MIN_WIDTH,
    Math.min(640, typeof window === 'undefined' ? 640 : window.innerWidth - 320),
  );
}
const typeColors: Record<CardType, string> = {
  outcome: 'text-outcome',
  opportunity: 'text-opportunity',
  solution: 'text-solution',
  experiment: 'text-experiment',
};

function ancestorIds(tree: OSTTree, cardId: string): Set<string> {
  const ancestors = new Set<string>();
  let parentId = tree.cards[cardId]?.parentId;
  while (parentId && !ancestors.has(parentId)) {
    ancestors.add(parentId);
    parentId = tree.cards[parentId]?.parentId;
  }
  return ancestors;
}

function outlineText(tree: OSTTree): string {
  const lines: string[] = [];
  const visit = (cardId: string, depth: number) => {
    const card = tree.cards[cardId];
    if (!card) return;
    lines.push(`${'  '.repeat(depth)}- ${card.title}`);
    for (const childId of card.children) visit(childId, depth + 1);
  };
  for (const rootId of tree.rootIds) visit(rootId, 0);
  return lines.join('\n');
}

interface OutlinePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (cardId: string) => void;
}

export function OutlinePanel({ open, onOpenChange, onNavigate }: OutlinePanelProps) {
  const tree = useOSTStore((state) => state.tree);
  const selectedCardId = useOSTStore((state) => state.selectedCardId);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const isMobile = useIsMobile();
  const cardCount = Object.keys(tree.cards).length;
  const [preferredWidth, setPreferredWidth] = useState(DEFAULT_WIDTH);
  const [maxWidth, setMaxWidth] = useState(maximumOutlineWidth);
  const [copied, setCopied] = useState(false);
  const width = Math.min(preferredWidth, maxWidth);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copyOutline = async () => {
    try {
      await navigator.clipboard.writeText(outlineText(tree));
      setCopied(true);
    } catch {
      setCopied(false);
      toast({
        variant: 'destructive',
        title: 'Could not copy outline',
        description: 'Clipboard access is unavailable. Please try again.',
      });
    }
  };

  useEffect(() => {
    const updateMaximum = () => setMaxWidth(maximumOutlineWidth());
    window.addEventListener('resize', updateMaximum);
    return () => window.removeEventListener('resize', updateMaximum);
  }, []);

  useEffect(() => {
    if (!selectedCardId) return;
    const ancestors = ancestorIds(tree, selectedCardId);
    setCollapsedIds((previous) => {
      if (![...ancestors].some((id) => previous.has(id))) return previous;
      return new Set([...previous].filter((id) => !ancestors.has(id)));
    });
  }, [selectedCardId, tree]);

  const navigate = (cardId: string) => {
    const state = useOSTStore.getState();
    if (!state.tree.cards[cardId]) return;
    const ancestors = ancestorIds(state.tree, cardId);
    state.setCollapsedCards(state.collapsedCardIds.filter((id) => !ancestors.has(id)));
    state.selectCard(cardId);
    onNavigate(cardId);
    if (isMobile) onOpenChange(false);
  };

  const renderBranch = (cardId: string, depth: number) => {
    const card = tree.cards[cardId];
    if (!card) return null;
    const Icon = typeIcons[card.type];
    const expanded = !collapsedIds.has(cardId);
    const selected = selectedCardId === cardId;

    return (
      <li key={cardId}>
        <div
          className={cn(
            'flex min-h-8 items-center rounded-md',
            selected && 'bg-primary/10 text-primary',
          )}
          style={{ paddingLeft: depth * 16 }}
        >
          {card.children.length > 0 ? (
            <button
              type="button"
              className="flex h-8 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`${expanded ? 'Collapse' : 'Expand'} ${card.title} in outline`}
              aria-expanded={expanded}
              title={expanded ? 'Collapse branch' : 'Expand branch'}
              onClick={() =>
                setCollapsedIds((previous) => {
                  const next = new Set(previous);
                  if (next.has(cardId)) next.delete(cardId);
                  else next.add(cardId);
                  return next;
                })
              }
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}
          <button
            type="button"
            data-outline-card-id={cardId}
            aria-current={selected ? 'true' : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`${card.type.charAt(0).toUpperCase() + card.type.slice(1)}: ${card.title}`}
            onClick={() => navigate(cardId)}
          >
            <Icon className={cn('h-4 w-4 shrink-0', typeColors[card.type])} aria-hidden="true" />
            <span className="truncate">{card.title}</span>
          </button>
        </div>
        {expanded && card.children.length > 0 && (
          <ul>{card.children.map((id) => renderBranch(id, depth + 1))}</ul>
        )}
      </li>
    );
  };

  const contents = (
    <>
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-3">
        <div className="flex items-center gap-2">
          {isMobile ? (
            <SheetTitle className="text-sm font-semibold">Outline</SheetTitle>
          ) : (
            <h2 className="text-sm font-semibold">Outline</h2>
          )}
          <span className="text-xs text-muted-foreground">
            {cardCount} {cardCount === 1 ? 'card' : 'cards'}
          </span>
        </div>
        <div className={cn('flex items-center gap-1', isMobile && 'mr-8')}>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Copy outline"
            title={copied ? 'Outline copied' : 'Copy outline'}
            disabled={cardCount === 0}
            onClick={() => void copyOutline()}
          >
            {copied ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          <span role="status" className="sr-only">
            {copied ? 'Outline copied' : ''}
          </span>
          {!isMobile && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label="Close outline"
              title="Close outline"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
      <nav aria-label="OST outline" className="min-h-0 flex-1 overflow-auto p-2">
        {tree.rootIds.length ? (
          <ul>{tree.rootIds.map((id) => renderBranch(id, 0))}</ul>
        ) : (
          <p className="px-3 py-4 text-sm text-muted-foreground">
            No cards yet. Add an outcome to start your tree.
          </p>
        )}
      </nav>
    </>
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          id="ost-outline"
          side="left"
          className="z-[70] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-0 bg-card p-0"
        >
          <SheetDescription className="sr-only">
            Navigate the cards in your opportunity solution tree.
          </SheetDescription>
          {contents}
        </SheetContent>
      </Sheet>
    );
  }

  return open ? (
    <aside
      id="ost-outline"
      aria-label="Outline panel"
      className="relative flex shrink-0 flex-col border-r border-border bg-card"
      style={{ width }}
    >
      {contents}
      <PanelResizeHandle
        edge="right"
        label="Resize outline"
        controls="ost-outline"
        width={width}
        minWidth={MIN_WIDTH}
        maxWidth={maxWidth}
        defaultWidth={DEFAULT_WIDTH}
        onResize={setPreferredWidth}
      />
    </aside>
  ) : null;
}
