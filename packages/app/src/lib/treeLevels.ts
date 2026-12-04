import type { CardType, OSTTree } from '@ost-builder/shared';

type TreeLevel = number | 'all';

const CARD_TYPE_LABELS = [
  ['outcome', 'outcomes'],
  ['opportunity', 'opportunities'],
  ['solution', 'solutions'],
  ['experiment', 'experiments'],
] as const;

export function getTreeLevels(
  tree: OSTTree,
  collapsedIds: string[],
): { maxLevel: number; level: TreeLevel | 'custom'; levelLabels: string[] } {
  const collapsed = new Set(collapsedIds);
  const typesByLevel: Set<CardType>[] = [];
  let maxLevel = 0;
  let deepestVisibleLevel = 0;
  let cutoff: number | null = null;

  const visit = (id: string, level: number, visible: boolean) => {
    const card = tree.cards[id];
    if (!card) return;
    maxLevel = Math.max(maxLevel, level);
    (typesByLevel[level - 1] ??= new Set()).add(card.type);
    if (visible) {
      deepestVisibleLevel = Math.max(deepestVisibleLevel, level);
      if (card.children.length > 0 && collapsed.has(id)) {
        cutoff = Math.min(cutoff ?? level, level);
      }
    }
    for (const childId of card.children) {
      visit(childId, level + 1, visible && !collapsed.has(id));
    }
  };

  for (const rootId of tree.rootIds) visit(rootId, 1, true);

  return {
    maxLevel,
    level: cutoff === null ? 'all' : deepestVisibleLevel > cutoff ? 'custom' : cutoff,
    levelLabels: typesByLevel.map((types, index) => {
      if (index === 0) return 'Root outcomes';
      const label = CARD_TYPE_LABELS.filter(([type]) => types.has(type))
        .map(([, name]) => name)
        .join(', ');
      return label.charAt(0).toUpperCase() + label.slice(1);
    }),
  };
}

export function getCollapsedCardsForLevel(tree: OSTTree, level: TreeLevel): string[] {
  if (level === 'all') return [];
  const collapsed: string[] = [];
  const visit = (id: string, currentLevel: number) => {
    const card = tree.cards[id];
    if (!card || card.children.length === 0) return;
    if (currentLevel >= level) {
      collapsed.push(id);
      return;
    }
    for (const childId of card.children) visit(childId, currentLevel + 1);
  };
  for (const rootId of tree.rootIds) visit(rootId, 1);
  return collapsed;
}
