import { ALLOWED_CHILD_TYPES, parseMarkdownToTree } from '@ost-builder/shared';
import type { CardStatus, CardType, OSTCard } from '@ost-builder/shared';
import { useOSTStore } from '@/store/ostStore';
import { saveLocalSnapshot } from '@/lib/localSnapshots';
import { requestConfirmation } from '@/lib/webmcpConfirm';

/**
 * Experimental WebMCP integration (https://developer.chrome.com/docs/ai/webmcp).
 * Exposes the OST tree as tools to in-browser AI agents. A no-op where WebMCP is unavailable.
 * The spec is still changing, so all spec-specific calls live in this file.
 */

type Args = Record<string, unknown>;

type ToolResult = { content: { type: 'text'; text: string }[] };

export type WebMcpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args: Args) => Promise<ToolResult>;
};

type ModelContextLike = {
  registerTool: (tool: WebMcpTool, options?: { signal?: AbortSignal }) => unknown;
};

const CARD_TYPES: CardType[] = ['outcome', 'opportunity', 'solution', 'experiment'];
const CARD_STATUSES: CardStatus[] = ['on-track', 'at-risk', 'next', 'done', 'none'];

const respond = (data: Record<string, unknown>): ToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(data) }],
});
const ok = (data: Record<string, unknown> = {}) => respond({ ok: true, ...data });
const fail = (error: string) => respond({ ok: false, error });

const store = () => useOSTStore.getState();

const serializeCard = (card: OSTCard) => ({
  id: card.id,
  type: card.type,
  title: card.title,
  status: card.status ?? 'none',
  description: card.description,
  parentId: card.parentId,
  children: card.children,
});

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

function countDescendants(id: string): number {
  const { cards } = store().tree;
  const walk = (cardId: string): number =>
    (cards[cardId]?.children ?? []).reduce((sum, child) => sum + 1 + walk(child), 0);
  return walk(id);
}

/** Keep a recoverable copy (visible in the Library) before an agent changes the tree. */
function backupBeforeAgentEdit(action: string) {
  const state = store();
  saveLocalSnapshot({
    name: `Before agent ${action} – ${new Date().toLocaleString()}`,
    markdown: state.markdown,
    settings: {
      layoutDirection: state.layoutDirection,
      experimentLayout: state.experimentLayout,
      viewDensity: state.viewDensity,
    },
    collapsedIds: state.collapsedCardIds,
  });
}

async function confirmDestructive(title: string, description: string): Promise<ToolResult | null> {
  const result = await requestConfirmation({ title, description });
  if (result === 'confirmed') return null;
  if (result === 'busy') {
    return fail('busy: another confirmation is already waiting for the user. Try again later.');
  }
  if (result === 'unavailable') return fail('confirmation is unavailable, so nothing was changed.');
  return fail('user_declined: the user declined this action. Nothing was changed.');
}

const cardIdSchema = (description: string) => ({ type: 'string', description });

export const ostTools: WebMcpTool[] = [
  {
    name: 'get_tree',
    description:
      'Read the current Opportunity Solution Tree: project name, markdown, selected card and all cards with their ids, types, titles, statuses and relationships.',
    inputSchema: { type: 'object', properties: {} },
    execute: async () => {
      const state = store();
      return ok({
        projectName: state.projectName,
        markdown: state.markdown,
        selectedCardId: state.selectedCardId,
        rootIds: state.tree.rootIds,
        cards: Object.values(state.tree.cards).map(serializeCard),
      });
    },
  },
  {
    name: 'get_share_link',
    description: 'Get a shareable link that contains the current tree.',
    inputSchema: { type: 'object', properties: {} },
    execute: async () => ok({ url: store().getShareLink() }),
  },
  {
    name: 'add_card',
    description:
      'Add a card to the tree. Opportunities go under outcomes (or other opportunities), solutions under opportunities, experiments under solutions. Use parentId null for a top-level card. Returns the new card id.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: CARD_TYPES },
        parentId: {
          type: ['string', 'null'],
          description: 'Id of the parent card. Use null for a top-level card.',
        },
        title: { type: 'string' },
        status: { type: 'string', enum: CARD_STATUSES },
      },
      required: ['type'],
    },
    execute: async (args) => {
      const type = args.type as CardType;
      if (!CARD_TYPES.includes(type)) return fail(`type must be one of: ${CARD_TYPES.join(', ')}`);

      const parentId = asString(args.parentId) ?? null;
      const status = asString(args.status) as CardStatus | undefined;
      if (status && !CARD_STATUSES.includes(status)) {
        return fail(`status must be one of: ${CARD_STATUSES.join(', ')}`);
      }

      if (parentId) {
        const parent = store().tree.cards[parentId];
        if (!parent) return fail(`parent card not found: ${parentId}`);
        if (!ALLOWED_CHILD_TYPES[parent.type].includes(type)) {
          return fail(`a ${type} cannot be placed under a ${parent.type}`);
        }
      }

      const title = asString(args.title)?.trim() || undefined;
      const id = store().addCard(type, parentId, title);
      store().setEditingCard(null); // don't pop an inline editor open on the user
      if (status && status !== 'none') store().updateCard(id, { status });
      return ok({ id });
    },
  },
  {
    name: 'update_card',
    description: 'Change the title, description or status of an existing card.',
    inputSchema: {
      type: 'object',
      properties: {
        id: cardIdSchema('Id of the card to update'),
        title: { type: 'string' },
        description: { type: 'string' },
        status: { type: 'string', enum: CARD_STATUSES },
      },
      required: ['id'],
    },
    execute: async (args) => {
      const id = asString(args.id);
      if (!id || !store().tree.cards[id]) return fail(`card not found: ${String(args.id)}`);

      const updates: Partial<OSTCard> = {};
      if (args.title !== undefined) {
        const title = asString(args.title)?.trim();
        if (!title) return fail('title must be a non-empty string');
        updates.title = title;
      }
      if (args.description !== undefined) {
        const description = asString(args.description);
        if (description === undefined) return fail('description must be a string');
        updates.description = description;
      }
      if (args.status !== undefined) {
        const status = asString(args.status) as CardStatus | undefined;
        if (!status || !CARD_STATUSES.includes(status)) {
          return fail(`status must be one of: ${CARD_STATUSES.join(', ')}`);
        }
        updates.status = status;
      }
      if (Object.keys(updates).length === 0) return fail('nothing to update');

      store().updateCard(id, updates);
      return ok({ card: serializeCard(store().tree.cards[id]) });
    },
  },
  {
    name: 'move_card',
    description:
      'Move a card (with its children) under a new parent. Use null as newParentId to make it top-level. Illegal moves (wrong type nesting, moving into its own subtree) are rejected.',
    inputSchema: {
      type: 'object',
      properties: {
        cardId: cardIdSchema('Id of the card to move'),
        newParentId: { type: ['string', 'null'] },
      },
      required: ['cardId', 'newParentId'],
    },
    execute: async (args) => {
      const cardId = asString(args.cardId);
      if (!cardId || !store().tree.cards[cardId]) return fail(`card not found: ${String(args.cardId)}`);
      const newParentId = asString(args.newParentId) ?? null;
      if (newParentId && !store().tree.cards[newParentId]) {
        return fail(`parent card not found: ${newParentId}`);
      }

      store().moveCard(cardId, newParentId);
      if (store().tree.cards[cardId].parentId !== newParentId) {
        return fail('that move is not allowed (check card types and that it is not a descendant)');
      }
      return ok();
    },
  },
  {
    name: 'convert_to_sub',
    description:
      'Turn an outcome/opportunity into a sub-level of its previous sibling of the same type.',
    inputSchema: {
      type: 'object',
      properties: { cardId: cardIdSchema('Id of the card') },
      required: ['cardId'],
    },
    execute: async (args) => {
      const cardId = asString(args.cardId);
      const card = cardId ? store().tree.cards[cardId] : undefined;
      if (!cardId || !card) return fail(`card not found: ${String(args.cardId)}`);

      const before = card.parentId;
      store().convertToSub(cardId);
      return store().tree.cards[cardId].parentId === before
        ? fail('cannot convert: needs a previous sibling of the same type')
        : ok();
    },
  },
  {
    name: 'convert_to_regular',
    description: 'Turn a sub-level card back into a regular card at its parent’s level.',
    inputSchema: {
      type: 'object',
      properties: { cardId: cardIdSchema('Id of the card') },
      required: ['cardId'],
    },
    execute: async (args) => {
      const cardId = asString(args.cardId);
      const card = cardId ? store().tree.cards[cardId] : undefined;
      if (!cardId || !card) return fail(`card not found: ${String(args.cardId)}`);

      const before = card.parentId;
      store().convertToRegular(cardId);
      return store().tree.cards[cardId].parentId === before
        ? fail('cannot convert: card is not a sub-level of a card with the same type')
        : ok();
    },
  },
  {
    name: 'delete_card',
    description:
      'DESTRUCTIVE: delete a card and all of its descendants. The user is asked to confirm first and a backup is saved to the Library.',
    inputSchema: {
      type: 'object',
      properties: { id: cardIdSchema('Id of the card to delete') },
      required: ['id'],
    },
    execute: async (args) => {
      const id = asString(args.id);
      const card = id ? store().tree.cards[id] : undefined;
      if (!id || !card) return fail(`card not found: ${String(args.id)}`);

      const descendants = countDescendants(id);
      const declined = await confirmDestructive(
        'Allow agent to delete a card?',
        `An AI agent wants to delete “${card.title}”${
          descendants > 0 ? ` and its ${descendants} nested card${descendants === 1 ? '' : 's'}` : ''
        }. A backup is saved to your Library first.`,
      );
      if (declined) return declined;

      // The tree may have changed while the dialog was open.
      if (!store().tree.cards[id]) return fail(`card no longer exists: ${id}`);
      backupBeforeAgentEdit('delete');
      store().deleteCard(id);
      return ok({ deleted: 1 + descendants });
    },
  },
  {
    name: 'set_markdown',
    description:
      'DESTRUCTIVE: replace the entire tree with the given OST markdown. The user is asked to confirm first and a backup is saved to the Library. Call get_tree first to see the current format.',
    inputSchema: {
      type: 'object',
      properties: { markdown: { type: 'string', description: 'Full OST markdown document' } },
      required: ['markdown'],
    },
    execute: async (args) => {
      const markdown = asString(args.markdown);
      if (!markdown?.trim()) return fail('markdown must be a non-empty string');

      const cardCount = Object.keys(parseMarkdownToTree(markdown).cards).length;
      if (cardCount === 0) return fail('the markdown contains no cards, so nothing was changed');

      const declined = await confirmDestructive(
        'Allow agent to replace your tree?',
        `An AI agent wants to replace your whole tree with new content (${cardCount} cards). A backup of the current tree is saved to your Library first.`,
      );
      if (declined) return declined;

      backupBeforeAgentEdit('replace');
      store().setMarkdown(markdown);
      return ok({ cards: cardCount });
    },
  },
];

function getModelContext(): ModelContextLike | undefined {
  if (typeof document === 'undefined') return undefined;
  // The spec draft uses `document.modelContext`; earlier builds used `navigator.modelContext`.
  const candidate =
    (document as unknown as { modelContext?: ModelContextLike }).modelContext ??
    (navigator as unknown as { modelContext?: ModelContextLike }).modelContext;
  return candidate && typeof candidate.registerTool === 'function' ? candidate : undefined;
}

/** Register the OST tools with WebMCP when available. Returns a cleanup function. */
export function registerOstTools(): () => void {
  const modelContext = getModelContext();
  if (!modelContext) return () => {};

  const controller = new AbortController();
  for (const tool of ostTools) {
    try {
      const result = modelContext.registerTool(tool, { signal: controller.signal });
      if (result instanceof Promise) result.catch(() => {});
    } catch {
      // WebMCP is experimental; never let registration problems break the app.
    }
  }
  return () => controller.abort();
}
