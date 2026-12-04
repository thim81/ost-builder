import { describe, expect, it } from 'vitest';
import { parseMarkdownToTree } from '@ost-builder/shared';
import { getCollapsedCardsForLevel, getTreeLevels } from '@/lib/treeLevels';

const tree = parseMarkdownToTree(`# Levels
## [Outcome] First root
### [Opportunity] A
### > [Opportunity] Nested A
#### [Solution] Deep solution
##### [Experiment] Deep experiment
### [Opportunity] B
#### [Solution] Short solution
## [Outcome] Second root
### [Opportunity] C
#### [Solution] Other solution
## [Outcome] Leaf root
`);

const ids = (...titles: string[]) =>
  titles.map((title) => {
    const card = Object.values(tree.cards).find((card) => card.title === title);
    if (!card) throw new Error(`Missing fixture card: ${title}`);
    return card.id;
  });

const titles = (cardIds: string[]) => cardIds.map((id) => tree.cards[id].title).sort();

describe('tree level controls', () => {
  it('counts structural depth, including sub-opportunities, across all roots', () => {
    expect(getTreeLevels(tree, [])).toEqual({
      maxLevel: 5,
      level: 'all',
      levelLabels: [
        'Root outcomes',
        'Opportunities',
        'Opportunities, solutions',
        'Solutions',
        'Experiments',
      ],
    });
  });

  it.each([
    [1, ['First root', 'Second root']],
    [2, ['A', 'B', 'C']],
    [3, ['Nested A']],
    [4, ['Deep solution']],
    [5, []],
    ['all', []],
  ] as const)(
    'shows through level %s, opening ancestors and leaving early leaves visible',
    (level, expected) => {
      expect(titles(getCollapsedCardsForLevel(tree, level))).toEqual([...expected].sort());
    },
  );

  it.each([
    [['First root', 'Second root'], 1],
    [['A', 'B', 'C'], 2],
    [['Nested A'], 3],
    [['Deep solution'], 4],
    [['A'], 'custom'],
    [['A', 'B'], 'custom'],
  ] as const)('recognizes the visible cutoff for %j', (collapsed, expected) => {
    expect(getTreeLevels(tree, ids(...collapsed)).level).toBe(expected);
  });

  it('ignores hidden collapse flags when inferring the current level', () => {
    expect(getTreeLevels(tree, ids('First root', 'Second root', 'A', 'Deep solution')).level).toBe(
      1,
    );
  });

  it('ignores stale IDs and leaf collapse flags from saved trees', () => {
    expect(
      getTreeLevels(tree, ['deleted-card', ...ids('Deep experiment', 'Leaf root')]).level,
    ).toBe('all');
  });

  it('handles an empty tree', () => {
    const empty = parseMarkdownToTree('# Empty');
    expect(getTreeLevels(empty, [])).toEqual({ maxLevel: 0, level: 'all', levelLabels: [] });
    expect(getCollapsedCardsForLevel(empty, 1)).toEqual([]);
  });
});
