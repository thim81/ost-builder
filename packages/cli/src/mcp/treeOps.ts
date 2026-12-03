import { randomUUID } from 'node:crypto';
import {
  ALLOWED_CHILD_TYPES,
  parseMarkdownToTree,
  serializeTreeToMarkdown,
  type CardStatus,
  type CardType,
  type OSTCard,
  type OSTTree,
} from '@ost-builder/shared';

/**
 * Pure tree operations used by the MCP tools. Nothing here touches the disk, the network
 * or stdout (stdout is the MCP protocol channel).
 */

export const CARD_TYPES: CardType[] = ['outcome', 'opportunity', 'solution', 'experiment'];
export const CARD_STATUSES: CardStatus[] = ['on-track', 'at-risk', 'next', 'done', 'none'];

export type Metrics = { start: number; current: number; target: number };

export type LoadedTree = { tree: OSTTree; name: string };

export type OutlineNode = {
  id: string;
  type: CardType;
  title: string;
  status?: CardStatus;
  description?: string;
  metrics?: Metrics;
  children: OutlineNode[];
};

export type ValidationIssue = { level: 'error' | 'warning'; message: string; node?: string };

const PATH_SEPARATOR = ' > ';
const DEFAULT_NAME = 'My Opportunity Solution Tree';

export function extractName(markdown: string): string {
  const first = markdown.split('\n').find((line) => line.trim() !== '') ?? '';
  const match = first.trim().match(/^#\s+(.+)$/);
  return match?.[1]?.trim() || DEFAULT_NAME;
}

export function loadTree(markdown: string): LoadedTree {
  return { tree: parseMarkdownToTree(markdown), name: extractName(markdown) };
}

export function renderTree({ tree, name }: LoadedTree): string {
  return serializeTreeToMarkdown(tree, name);
}

const CARD_HEADING = /^#{2,5}\s/;

/** Everything before the first card heading (title line, intro prose, ...). */
export function splitPreamble(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const first = lines.findIndex((line) => CARD_HEADING.test(line));
  return (first === -1 ? lines : lines.slice(0, first)).join('\n');
}

/** Render the tree, keeping the original preamble (title + intro text) verbatim. */
export function renderTreeWithPreamble(loaded: LoadedTree, preamble: string): string {
  const body = serializeTreeToMarkdown(loaded.tree);
  return preamble.trim() ? `${preamble.trimEnd()}\n\n${body}` : body;
}

/** Non-empty lines only: blank-line layout is cosmetic, text is not. */
const contentLines = (md: string) =>
  md
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '');

/** True when re-rendering the untouched file would change more than whitespace (content would be lost). */
export function isLossyRewrite(source: string): boolean {
  const loaded = loadTree(source);
  const rewritten = renderTreeWithPreamble(loaded, splitPreamble(source));
  const before = contentLines(source);
  const after = contentLines(rewritten);
  return before.length !== after.length || before.some((line, i) => line !== after[i]);
}

function cleanTitle(title: string): string {
  const value = title.replace(/\s+/g, ' ').trim();
  if (!value) throw new Error('Title must not be empty.');
  return value;
}

/** Card titles are written into a heading line, where the parser reads `@status` and `{#id}`. */
function cleanCardTitle(title: string): string {
  const value = cleanTitle(title);
  if (/@(on-track|at-risk|next|done|none)$/i.test(value)) {
    throw new Error(
      `Title "${value}" ends with a status tag (@on-track, @at-risk, @next, @done, @none), which would be read as the status. Reword the title and set the status with the status field.`,
    );
  }
  if (/\{#[^}]*\}/.test(value)) {
    throw new Error(
      `Title "${value}" contains "{#...}", which is reserved for ids. Reword the title.`,
    );
  }
  return value;
}

function cleanDescription(description: string | undefined): string | undefined {
  if (description === undefined) return undefined;
  const value = description.replace(/\r\n/g, '\n').trim();
  if (!value) return undefined;
  if (value.split('\n').some((line) => /^#{1,6}\s/.test(line))) {
    throw new Error(
      'Description lines must not start with "#" (they would be parsed as new cards). Use plain text or bullet lists.',
    );
  }
  if (value.split('\n').some((line) => /^-\s*(start|current|target):/i.test(line))) {
    throw new Error(
      'Description lines must not look like metrics ("- start:", "- current:", "- target:"): they would be read as outcome metrics or dropped. Use the metrics field, or reword the line.',
    );
  }
  return value;
}

function assertMetricsAllowed(type: CardType, metrics: Metrics | undefined) {
  if (metrics && type !== 'outcome') {
    throw new Error('Metrics (start/current/target) are only supported on outcomes.');
  }
}

/**
 * Resolve a node reference. Accepts a card id (as returned by ost_get_tree), a title path
 * ("Grow MAU > Users churn early > Onboarding checklist"), or a bare title when it is unique.
 */
export function resolveRef(tree: OSTTree, ref: string): OSTCard {
  const trimmed = ref.trim();
  if (!trimmed) throw new Error('Node reference must not be empty.');
  if (tree.cards[trimmed]) return tree.cards[trimmed];

  const norm = (value: string) => value.trim().toLowerCase();
  const segments = trimmed.split(PATH_SEPARATOR).map(norm);

  if (segments.length === 1) {
    const matches = Object.values(tree.cards).filter((card) => norm(card.title) === segments[0]);
    if (matches.length === 1) return matches[0];
    if (matches.length === 0) throw new Error(`No node found for "${ref}".`);
    throw new Error(
      `"${ref}" is ambiguous (${matches.length} nodes share that title). Use a full path like "Parent${PATH_SEPARATOR}Child" or an id.`,
    );
  }

  let candidates: string[] = tree.rootIds;
  let current: OSTCard | undefined;
  for (const segment of segments) {
    const matches: OSTCard[] = candidates
      .map((id) => tree.cards[id])
      .filter((card): card is OSTCard => !!card && norm(card.title) === segment);
    if (matches.length === 0)
      throw new Error(`No node found for "${ref}" (stuck at "${segment}").`);
    if (matches.length > 1)
      throw new Error(`Path "${ref}" is ambiguous at "${segment}". Use an id.`);
    current = matches[0];
    candidates = current.children;
  }
  return current as OSTCard;
}

export function pathOf(tree: OSTTree, card: OSTCard): string {
  const parts: string[] = [];
  let cursor: OSTCard | undefined = card;
  while (cursor) {
    parts.unshift(cursor.title);
    cursor = cursor.parentId ? tree.cards[cursor.parentId] : undefined;
  }
  return parts.join(PATH_SEPARATOR);
}

function newId(): string {
  return `n_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
}

function assertCanContain(parent: OSTCard, childType: CardType) {
  if (!ALLOWED_CHILD_TYPES[parent.type].includes(childType)) {
    const allowed = ALLOWED_CHILD_TYPES[parent.type];
    throw new Error(
      `A ${childType} cannot go under a ${parent.type}. ${parent.type[0].toUpperCase()}${parent.type.slice(1)}s can contain: ${allowed.length ? allowed.join(', ') : 'nothing'}.`,
    );
  }
}

function insertAt(list: string[], id: string, index?: number) {
  if (index === undefined || index < 0 || index >= list.length) list.push(id);
  else list.splice(index, 0, id);
}

export function createTree(input: {
  name: string;
  outcome: string;
  description?: string;
  metrics?: Metrics;
}): string {
  const loaded: LoadedTree = {
    tree: { id: randomUUID(), name: input.name, cards: {}, rootIds: [] },
    name: cleanTitle(input.name),
  };
  addNode(loaded.tree, {
    type: 'outcome',
    title: input.outcome,
    description: input.description,
    metrics: input.metrics,
  });
  return renderTree(loaded);
}

export function addNode(
  tree: OSTTree,
  input: {
    parent?: string;
    type: CardType;
    title: string;
    description?: string;
    status?: CardStatus;
    metrics?: Metrics;
    index?: number;
  },
): OSTCard {
  const title = cleanCardTitle(input.title);
  const description = cleanDescription(input.description);
  assertMetricsAllowed(input.type, input.metrics);

  let parent: OSTCard | null = null;
  if (input.parent) {
    parent = resolveRef(tree, input.parent);
    assertCanContain(parent, input.type);
  } else if (input.type !== 'outcome') {
    throw new Error(`A ${input.type} needs a parent. Only outcomes can be top-level.`);
  }

  const now = new Date();
  const card: OSTCard = {
    id: newId(),
    type: input.type,
    title,
    description,
    status: input.status ?? 'none',
    parentId: parent ? parent.id : null,
    children: [],
    metrics: input.metrics,
    createdAt: now,
    updatedAt: now,
  };
  tree.cards[card.id] = card;
  insertAt(parent ? parent.children : tree.rootIds, card.id, input.index);
  return card;
}

export function updateNode(
  tree: OSTTree,
  ref: string,
  patch: {
    title?: string;
    description?: string | null;
    status?: CardStatus;
    metrics?: Metrics | null;
  },
): OSTCard {
  const card = resolveRef(tree, ref);
  if (patch.title !== undefined) card.title = cleanCardTitle(patch.title);
  if (patch.description !== undefined) {
    card.description = patch.description === null ? undefined : cleanDescription(patch.description);
  }
  if (patch.status !== undefined) card.status = patch.status;
  if (patch.metrics !== undefined) {
    if (patch.metrics === null) card.metrics = undefined;
    else {
      assertMetricsAllowed(card.type, patch.metrics);
      card.metrics = patch.metrics;
    }
  }
  card.updatedAt = new Date();
  return card;
}

function detach(tree: OSTTree, card: OSTCard) {
  const list = card.parentId ? tree.cards[card.parentId]?.children : tree.rootIds;
  if (!list) return;
  const at = list.indexOf(card.id);
  if (at >= 0) list.splice(at, 1);
}

function isDescendant(tree: OSTTree, ancestor: OSTCard, candidate: OSTCard): boolean {
  let cursor: OSTCard | undefined = candidate;
  while (cursor) {
    if (cursor.id === ancestor.id) return true;
    cursor = cursor.parentId ? tree.cards[cursor.parentId] : undefined;
  }
  return false;
}

export function moveNode(
  tree: OSTTree,
  ref: string,
  newParent: string | null | undefined,
  index?: number,
): OSTCard {
  const card = resolveRef(tree, ref);
  let parent: OSTCard | null = null;
  if (newParent) {
    parent = resolveRef(tree, newParent);
    if (isDescendant(tree, card, parent)) {
      throw new Error('Cannot move a node into itself or one of its own descendants.');
    }
    assertCanContain(parent, card.type);
  } else if (card.type !== 'outcome') {
    throw new Error(`A ${card.type} needs a parent. Only outcomes can be top-level.`);
  }

  detach(tree, card);
  card.parentId = parent ? parent.id : null;
  insertAt(parent ? parent.children : tree.rootIds, card.id, index);
  card.updatedAt = new Date();
  return card;
}

/** Removes a node and its whole subtree. Returns the number of removed nodes. */
export function deleteNode(tree: OSTTree, ref: string): { removed: number; title: string } {
  const card = resolveRef(tree, ref);
  detach(tree, card);
  let removed = 0;
  const walk = (id: string) => {
    const node = tree.cards[id];
    if (!node) return;
    node.children.forEach(walk);
    delete tree.cards[id];
    removed += 1;
  };
  walk(card.id);
  return { removed, title: card.title };
}

export function toOutline(tree: OSTTree): OutlineNode[] {
  const build = (id: string): OutlineNode | null => {
    const card = tree.cards[id];
    if (!card) return null;
    const node: OutlineNode = {
      id: card.id,
      type: card.type,
      title: card.title,
      children: card.children.map(build).filter((n): n is OutlineNode => n !== null),
    };
    if (card.status && card.status !== 'none') node.status = card.status;
    if (card.description) node.description = card.description;
    if (card.metrics) node.metrics = card.metrics;
    return node;
  };
  return tree.rootIds.map(build).filter((n): n is OutlineNode => n !== null);
}

export function countNodes(tree: OSTTree): Record<CardType, number> {
  const counts: Record<CardType, number> = {
    outcome: 0,
    opportunity: 0,
    solution: 0,
    experiment: 0,
  };
  for (const card of Object.values(tree.cards)) counts[card.type] += 1;
  return counts;
}

export function validateTree(tree: OSTTree): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const cards = Object.values(tree.cards);

  if (cards.length === 0) {
    issues.push({
      level: 'error',
      message:
        'No cards found. Use "## [Outcome] ...", "### [Opportunity] ...", "#### [Solution] ..." headings.',
    });
    return issues;
  }

  if (tree.rootIds.length === 0)
    issues.push({ level: 'error', message: 'Tree has no top-level outcome.' });

  for (const card of cards) {
    const where = pathOf(tree, card);
    if (!card.title.trim())
      issues.push({ level: 'error', message: 'Card with empty title.', node: where });
    if (!card.parentId && card.type !== 'outcome') {
      issues.push({
        level: 'error',
        message: `Top-level ${card.type} has no parent outcome.`,
        node: where,
      });
    }
    if (card.metrics && card.type !== 'outcome') {
      issues.push({ level: 'error', message: 'Only outcomes can have metrics.', node: where });
    }
    for (const childId of card.children) {
      const child = tree.cards[childId];
      if (child && !ALLOWED_CHILD_TYPES[card.type].includes(child.type)) {
        issues.push({
          level: 'error',
          message: `A ${child.type} ("${child.title}") cannot be a child of a ${card.type}.`,
          node: where,
        });
      }
    }
    if (card.type === 'outcome' && !card.metrics) {
      issues.push({
        level: 'warning',
        message:
          'Outcome has no metrics (start/current/target). Add a measurable target if possible.',
        node: where,
      });
    }
    if (
      card.type === 'outcome' &&
      !card.children.some((id) => tree.cards[id]?.type === 'opportunity')
    ) {
      issues.push({ level: 'warning', message: 'Outcome has no opportunities yet.', node: where });
    }
    if (card.type === 'opportunity' && card.children.length === 0) {
      issues.push({
        level: 'warning',
        message: 'Opportunity has no solutions or sub-opportunities yet.',
        node: where,
      });
    }
    if (card.type === 'solution' && card.children.length === 0) {
      issues.push({ level: 'warning', message: 'Solution has no experiments yet.', node: where });
    }
  }
  return issues;
}
