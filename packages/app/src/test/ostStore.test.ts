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
