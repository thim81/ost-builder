import { describe, expect, it } from 'vitest';
import {
  addNode,
  createTree,
  deleteNode,
  loadTree,
  moveNode,
  renderTree,
  resolveRef,
  toOutline,
  updateNode,
  validateTree,
} from './treeOps.js';

const base = () =>
  loadTree(
    createTree({
      name: 'Growth',
      outcome: 'Grow MAU',
      metrics: { start: 50, current: 80, target: 120 },
    }),
  );

describe('treeOps', () => {
  it('creates a tree that round-trips through markdown', () => {
    const md = createTree({
      name: 'Growth',
      outcome: 'Grow MAU',
      metrics: { start: 1, current: 2, target: 3 },
    });
    expect(md).toContain('# Growth');
    expect(md).toContain('## [Outcome] Grow MAU');
    const loaded = loadTree(md);
    expect(loaded.name).toBe('Growth');
    expect(renderTree(loaded)).toBe(md);
  });

  it('adds opportunity > solution > experiment and resolves title paths', () => {
    const loaded = base();
    addNode(loaded.tree, { parent: 'Grow MAU', type: 'opportunity', title: 'Users churn early' });
    addNode(loaded.tree, {
      parent: 'Users churn early',
      type: 'solution',
      title: 'Welcome emails',
    });
    addNode(loaded.tree, {
      parent: 'Grow MAU > Users churn early > Welcome emails',
      type: 'experiment',
      title: 'Subject line test',
      status: 'next',
    });
    const md = renderTree(loaded);
    expect(md).toContain('### [Opportunity] Users churn early');
    expect(md).toContain('##### [Experiment] Subject line test @next');
    expect(loadTree(md).tree.rootIds).toHaveLength(1);
  });

  it('supports sub-goals and sub-opportunities', () => {
    const loaded = base();
    addNode(loaded.tree, { parent: 'Grow MAU', type: 'outcome', title: 'Improve activation' });
    addNode(loaded.tree, {
      parent: 'Improve activation',
      type: 'opportunity',
      title: 'Confusing onboarding',
    });
    addNode(loaded.tree, {
      parent: 'Confusing onboarding',
      type: 'opportunity',
      title: 'Step 3 drop-off',
    });
    const md = renderTree(loaded);
    expect(md).toContain('## > [Outcome] Improve activation');
    expect(md).toContain('### > [Opportunity] Step 3 drop-off');
    const reparsed = loadTree(md);
    expect(
      resolveRef(
        reparsed.tree,
        'Grow MAU > Improve activation > Confusing onboarding > Step 3 drop-off',
      ).type,
    ).toBe('opportunity');
  });

  it('rejects invalid hierarchy and misplaced metrics', () => {
    const loaded = base();
    expect(() =>
      addNode(loaded.tree, { parent: 'Grow MAU', type: 'solution', title: 'x' }),
    ).toThrow(/cannot go under/);
    expect(() => addNode(loaded.tree, { type: 'opportunity', title: 'x' })).toThrow(
      /needs a parent/,
    );
    addNode(loaded.tree, { parent: 'Grow MAU', type: 'opportunity', title: 'Opp' });
    expect(() =>
      addNode(loaded.tree, {
        parent: 'Grow MAU',
        type: 'opportunity',
        title: 'Bad',
        metrics: { start: 0, current: 0, target: 1 },
      }),
    ).toThrow(/only supported on outcomes/);
    expect(() =>
      addNode(loaded.tree, { parent: 'Opp', type: 'solution', title: 'ok', description: '# no' }),
    ).toThrow(/must not start/);
  });

  it('reports ambiguous and missing references', () => {
    const loaded = base();
    addNode(loaded.tree, { parent: 'Grow MAU', type: 'opportunity', title: 'A' });
    addNode(loaded.tree, { parent: 'A', type: 'solution', title: 'Same' });
    addNode(loaded.tree, { parent: 'Grow MAU', type: 'opportunity', title: 'B' });
    addNode(loaded.tree, { parent: 'B', type: 'solution', title: 'Same' });
    expect(() => resolveRef(loaded.tree, 'Same')).toThrow(/ambiguous/);
    expect(resolveRef(loaded.tree, 'Grow MAU > B > Same').title).toBe('Same');
    expect(() => resolveRef(loaded.tree, 'Nope')).toThrow(/No node found/);
  });

  it('updates, moves and deletes nodes', () => {
    const loaded = base();
    addNode(loaded.tree, { parent: 'Grow MAU', type: 'opportunity', title: 'A' });
    addNode(loaded.tree, { parent: 'Grow MAU', type: 'opportunity', title: 'B' });
    addNode(loaded.tree, { parent: 'A', type: 'solution', title: 'S' });

    updateNode(loaded.tree, 'S', { title: 'S2', status: 'done', description: 'text' });
    expect(resolveRef(loaded.tree, 'S2').status).toBe('done');

    moveNode(loaded.tree, 'S2', 'B');
    expect(resolveRef(loaded.tree, 'Grow MAU > B > S2').title).toBe('S2');
    expect(() => moveNode(loaded.tree, 'Grow MAU', 'S2')).toThrow(/descendants/);
    expect(() => moveNode(loaded.tree, 'S2', 'Grow MAU')).toThrow(/cannot go under/);

    const result = deleteNode(loaded.tree, 'B');
    expect(result.removed).toBe(2);
    expect(toOutline(loaded.tree)[0].children.map((c) => c.title)).toEqual(['A']);
  });

  it('validates structure and warns about gaps', () => {
    const loaded = base();
    addNode(loaded.tree, { parent: 'Grow MAU', type: 'opportunity', title: 'Lonely' });
    const issues = validateTree(loaded.tree);
    expect(issues.some((i) => i.level === 'error')).toBe(false);
    expect(issues.some((i) => i.message.includes('no solutions'))).toBe(true);
    expect(validateTree(loadTree('just some text').tree)[0].level).toBe('error');
  });
});
