import { describe, it, expect, beforeEach } from 'vitest';
import { useOSTStore } from '@/store/ostStore';
import type { OSTCard } from '@ost-builder/shared';

const MD = `# T

## [Outcome] Goal
## > [Outcome] Sub-goal
### [Opportunity] Opp under sub-goal
#### [Solution] Sol
##### [Experiment] Exp
### [Opportunity] Opp A
### > [Opportunity] Sub-opp
### [Opportunity] Opp B
`;

const find = (title: string): OSTCard => {
  const card = Object.values(useOSTStore.getState().tree.cards).find((c) => c.title === title);
  if (!card) throw new Error(`card not found: ${title}`);
  return card;
};
const parentTitle = (title: string) => {
  const p = find(title).parentId;
  return p ? useOSTStore.getState().tree.cards[p].title : null;
};

beforeEach(() => {
  localStorage.clear();
  useOSTStore.getState().setMarkdown(MD);
});

describe('store: parsing sub-levels', () => {
  it('builds the expected hierarchy', () => {
    expect(parentTitle('Goal')).toBeNull();
    expect(parentTitle('Sub-goal')).toBe('Goal');
    expect(parentTitle('Opp under sub-goal')).toBe('Sub-goal');
    expect(parentTitle('Sub-opp')).toBe('Opp A');
    expect(parentTitle('Opp B')).toBe('Sub-goal');
  });
});

describe('store: moveCard type rules', () => {
  const move = (card: string, parent: string | null) =>
    useOSTStore.getState().moveCard(find(card).id, parent ? find(parent).id : null);

  it('allows an opportunity under another opportunity (sub-opportunity)', () => {
    move('Opp B', 'Opp A');
    expect(parentTitle('Opp B')).toBe('Opp A');
  });

  it('allows an outcome under another outcome (sub-goal)', () => {
    useOSTStore.getState().addCard('outcome', null, 'Second goal');
    move('Second goal', 'Goal');
    expect(parentTitle('Second goal')).toBe('Goal');
  });

  it('still allows solution -> other opportunity and experiment -> other solution', () => {
    useOSTStore.getState().addCard('solution', find('Opp A').id, 'Sol 2');
    move('Sol', 'Opp A');
    expect(parentTitle('Sol')).toBe('Opp A');
    move('Exp', 'Sol 2');
    expect(parentTitle('Exp')).toBe('Sol 2');
  });

  it.each([
    ['Sol', 'Goal'], // solution straight under outcome
    ['Exp', 'Opp A'], // experiment under opportunity
    ['Opp A', 'Sol'], // opportunity under solution
    ['Goal', 'Opp A'], // outcome under opportunity
    ['Opp A', 'Exp'], // anything under experiment
  ])('rejects moving %s under %s', (card, parent) => {
    const before = useOSTStore.getState().markdown;
    const oldParent = parentTitle(card);
    move(card, parent);
    expect(parentTitle(card)).toBe(oldParent);
    expect(useOSTStore.getState().markdown).toBe(before);
  });

  it('still blocks moving a card into itself or its descendants', () => {
    move('Goal', 'Sub-goal');
    expect(parentTitle('Goal')).toBeNull();
    move('Opp A', 'Sub-opp');
    expect(parentTitle('Opp A')).toBe('Sub-goal');
  });

  it('keeps sub-levels after a move + serialize + re-parse', () => {
    move('Opp B', 'Opp A');
    const md = useOSTStore.getState().markdown;
    useOSTStore.getState().setMarkdown(md);
    expect(parentTitle('Opp B')).toBe('Opp A');
    expect(parentTitle('Sub-opp')).toBe('Opp A');
  });

  it('moving a card to the root works for outcomes', () => {
    move('Sub-goal', null);
    expect(useOSTStore.getState().tree.rootIds).toContain(find('Sub-goal').id);
  });
});

describe('store: addCard under sub-levels', () => {
  it('adds a sub-opportunity and a solution to the same opportunity, solution stays on parent', () => {
    const a = find('Opp A').id;
    useOSTStore.getState().addCard('solution', a, 'Parent sol');
    useOSTStore.getState().addCard('opportunity', a, 'Sub-opp 2');
    const md = useOSTStore.getState().markdown;
    useOSTStore.getState().setMarkdown(md);
    expect(parentTitle('Parent sol')).toBe('Opp A');
    expect(parentTitle('Sub-opp 2')).toBe('Opp A');
    expect(md).toMatch(/^### > \[Opportunity\] Sub-opp 2$/m);
  });
});

describe('store: convertToSub', () => {
  const convert = (title: string) => useOSTStore.getState().convertToSub(find(title).id);

  it('nests an opportunity under its previous same-type sibling, keeping its children', () => {
    useOSTStore.getState().setMarkdown('## G\n### A\n### B\n#### S\n');
    convert('B');
    expect(parentTitle('B')).toBe('A');
    expect(parentTitle('S')).toBe('B');
    expect(useOSTStore.getState().markdown).toMatch(/^### > \[Opportunity\] B$/m);
  });

  it('skips siblings of other types when finding the previous one', () => {
    useOSTStore.getState().setMarkdown('## G\n### A\n#### S\n### B\n');
    convert('B');
    expect(parentTitle('B')).toBe('A');
  });

  it('nests a root outcome under the previous root outcome', () => {
    useOSTStore.getState().setMarkdown('## G1\n## G2\n');
    convert('G2');
    expect(parentTitle('G2')).toBe('G1');
    expect(useOSTStore.getState().tree.rootIds).toHaveLength(1);
  });

  it('does nothing for the first sibling or for solutions', () => {
    useOSTStore.getState().setMarkdown('## G\n### A\n#### S1\n#### S2\n');
    const before = useOSTStore.getState().markdown;
    convert('A');
    convert('S2');
    expect(useOSTStore.getState().markdown).toBe(before);
  });
});

describe('store: convertToRegular', () => {
  const convertBack = (title: string) => useOSTStore.getState().convertToRegular(find(title).id);

  it('moves a sub-opportunity to sit right after its parent', () => {
    useOSTStore.getState().setMarkdown('## G\n### A\n### > A1\n#### S\n### B\n');
    convertBack('A1');
    expect(parentTitle('A1')).toBe('G');
    expect(parentTitle('S')).toBe('A1');
    const g = find('G');
    const order = g.children.map((id) => useOSTStore.getState().tree.cards[id].title);
    expect(order).toEqual(['A', 'A1', 'B']);
    expect(useOSTStore.getState().markdown).not.toMatch(/^### >/m);
  });

  it('moves a sub-goal to the root after its parent, and roundtrips with convertToSub', () => {
    useOSTStore.getState().setMarkdown('## G1\n## > Sub\n## G2\n');
    convertBack('Sub');
    const { tree } = useOSTStore.getState();
    expect(tree.rootIds.map((id) => tree.cards[id].title)).toEqual(['G1', 'Sub', 'G2']);
    useOSTStore.getState().convertToSub(find('Sub').id);
    expect(parentTitle('Sub')).toBe('G1');
  });

  it('does nothing for a card that is not a sub-level', () => {
    useOSTStore.getState().setMarkdown('## G\n### A\n');
    const before = useOSTStore.getState().markdown;
    convertBack('A');
    expect(useOSTStore.getState().markdown).toBe(before);
  });
});
