import { useMemo } from 'react';
import { ChevronDown, Layers } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getCollapsedCardsForLevel, getTreeLevels } from '@/lib/treeLevels';
import { useOSTStore } from '@/store/ostStore';

export function TreeLevelsAction() {
  const tree = useOSTStore((state) => state.tree);
  const collapsedIds = useOSTStore((state) => state.collapsedCardIds);
  const setCollapsedCards = useOSTStore((state) => state.setCollapsedCards);
  const { maxLevel, level, levelLabels } = useMemo(
    () => getTreeLevels(tree, collapsedIds),
    [tree, collapsedIds],
  );
  const label = level === 'all' ? 'All' : level === 'custom' ? 'Custom' : level;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2"
          disabled={maxLevel === 0}
          aria-label={`Tree levels: ${label}`}
          title={`Tree levels: ${label}. Show the tree through a chosen level`}
        >
          <Layers className="h-4 w-4" aria-hidden="true" />
          <span>{label}</span>
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto"
      >
        <DropdownMenuLabel>Show through level</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={String(level)}
          onValueChange={(value) =>
            setCollapsedCards(
              getCollapsedCardsForLevel(tree, value === 'all' ? 'all' : Number(value)),
            )
          }
        >
          {levelLabels.map((name, index) => (
            <DropdownMenuRadioItem key={index + 1} value={String(index + 1)}>
              {index + 1} · {name}
            </DropdownMenuRadioItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuRadioItem value="all">All levels</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
