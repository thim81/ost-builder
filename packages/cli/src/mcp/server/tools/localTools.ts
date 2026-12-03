import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { encodeMarkdownToUrlFragment } from '@ost-builder/shared';
import { DEFAULT_SHARE_BASE } from '../../../library.js';
import {
  CARD_STATUSES,
  CARD_TYPES,
  addNode,
  createTree,
  deleteNode,
  loadTree,
  moveNode,
  pathOf,
  updateNode,
  validateTree,
} from '../../treeOps.js';
import { edit, summarize } from '../editing.js';
import { readSource, writeNewMarkdownFile } from '../files.js';
import { json, safe } from '../results.js';
import {
  FILE_HELP,
  REF_HELP,
  metricsSchema,
  sourceShape,
  statusSchema,
  typeSchema,
} from '../schemas.js';

/** Tools that read and edit OST markdown files (or inline markdown) on the local machine. */
export function registerLocalTools(server: McpServer): void {
  server.registerTool(
    'ost_create_tree',
    {
      title: 'Create OST',
      description:
        'Create a new Opportunity Solution Tree with a single top-level outcome. Optionally write it to a .md file. Then use ost_add_node to add opportunities, solutions and experiments.',
      inputSchema: {
        name: z.string().describe('Name of the tree (becomes the "# Title" line).'),
        outcome: z
          .string()
          .describe('Title of the top-level outcome (the desired business/product outcome).'),
        description: z.string().optional(),
        metrics: metricsSchema.optional(),
        file: z.string().optional().describe(`${FILE_HELP} Omit to just return the markdown.`),
        overwrite: z
          .boolean()
          .optional()
          .describe('Allow overwriting an existing file. Default false.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    safe(({ name, outcome, description, metrics, file, overwrite }) => {
      const markdown = createTree({ name, outcome, description, metrics });
      const saved = file ? writeNewMarkdownFile(file, markdown, overwrite) : null;
      return json({ saved, markdown });
    }),
  );

  server.registerTool(
    'ost_get_tree',
    {
      title: 'Read OST',
      description:
        'Parse an OST markdown file (or inline markdown) and return its structure: counts and a nested outline with node ids, types, titles, status, descriptions and outcome metrics.',
      inputSchema: sourceShape,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe((args: { file?: string; markdown?: string }) => {
      const source = readSource(args);
      const loaded = loadTree(source.markdown);
      return json({ file: source.abs ?? null, ...summarize(loaded), markdown: source.markdown });
    }),
  );

  server.registerTool(
    'ost_add_node',
    {
      title: 'Add OST node',
      description:
        'Add a node to an OST. Hierarchy: outcome > opportunity > solution > experiment. A sub-goal is an outcome under an outcome; a sub-opportunity is an opportunity under an opportunity. Only outcomes may be top-level (omit "parent").',
      inputSchema: {
        ...sourceShape,
        type: typeSchema.describe('outcome | opportunity | solution | experiment'),
        title: z.string(),
        parent: z.string().optional().describe(`${REF_HELP} Omit only for a top-level outcome.`),
        description: z.string().optional().describe('Plain text; lines must not start with "#".'),
        status: statusSchema.optional().describe('on-track | at-risk | next | done | none'),
        metrics: metricsSchema.optional(),
        index: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe('Position among siblings. Default: append.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    safe((args) =>
      edit(args, ({ tree }) => {
        const card = addNode(tree, {
          parent: args.parent,
          type: args.type as (typeof CARD_TYPES)[number],
          title: args.title,
          description: args.description,
          status: args.status as (typeof CARD_STATUSES)[number] | undefined,
          metrics: args.metrics,
          index: args.index,
        });
        return { added: { type: card.type, path: pathOf(tree, card) } };
      }),
    ),
  );

  server.registerTool(
    'ost_update_node',
    {
      title: 'Update OST node',
      description:
        "Change a node's title, description, status or (outcome) metrics. Pass null to clear description/metrics.",
      inputSchema: {
        ...sourceShape,
        node: z.string().describe(REF_HELP),
        title: z.string().optional(),
        description: z.string().nullable().optional(),
        status: statusSchema.optional(),
        metrics: metricsSchema.nullable().optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    safe((args) =>
      edit(args, ({ tree }) => {
        const card = updateNode(tree, args.node, {
          title: args.title,
          description: args.description,
          status: args.status as (typeof CARD_STATUSES)[number] | undefined,
          metrics: args.metrics,
        });
        return { updated: { type: card.type, path: pathOf(tree, card) } };
      }),
    ),
  );

  server.registerTool(
    'ost_move_node',
    {
      title: 'Move OST node',
      description:
        'Move a node (with its subtree) under a different parent, or reorder it among siblings. The new parent must accept the node type. Omit newParent only to make an outcome top-level.',
      inputSchema: {
        ...sourceShape,
        node: z.string().describe(REF_HELP),
        newParent: z.string().optional().describe(REF_HELP),
        index: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe('Position among the new siblings. Default: append.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    safe((args) =>
      edit(args, ({ tree }) => {
        const card = moveNode(tree, args.node, args.newParent, args.index);
        return { moved: { type: card.type, path: pathOf(tree, card) } };
      }),
    ),
  );

  server.registerTool(
    'ost_delete_node',
    {
      title: 'Delete OST node',
      description:
        'Delete a node AND its entire subtree. Confirm with the user before deleting more than a single leaf.',
      inputSchema: { ...sourceShape, node: z.string().describe(REF_HELP) },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    safe((args) =>
      edit(args, ({ tree }) => {
        const { removed, title } = deleteNode(tree, args.node);
        return { deleted: { title, nodesRemoved: removed } };
      }),
    ),
  );

  server.registerTool(
    'ost_validate_tree',
    {
      title: 'Validate OST',
      description:
        'Check an OST for structural errors (invalid parent/child types, metrics on non-outcomes, orphans) and coaching warnings (outcome without metrics, opportunities without solutions, solutions without experiments).',
      inputSchema: sourceShape,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe((args: { file?: string; markdown?: string }) => {
      const { tree } = loadTree(readSource(args).markdown);
      const issues = validateTree(tree);
      return json({
        valid: !issues.some((i) => i.level === 'error'),
        errors: issues.filter((i) => i.level === 'error'),
        warnings: issues.filter((i) => i.level === 'warning'),
      });
    }),
  );

  server.registerTool(
    'ost_share_link',
    {
      title: 'OST share link',
      description:
        'Build a link that opens the tree in the OST Builder web app. The tree is encoded in the URL fragment, so nothing is uploaded. Very large trees produce long links; use ost_library_upload for those.',
      inputSchema: {
        ...sourceShape,
        shareBase: z
          .string()
          .url()
          .optional()
          .describe(`Web app base URL. Default ${DEFAULT_SHARE_BASE}`),
        name: z.string().optional().describe('Override the tree name.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe((args: { file?: string; markdown?: string; shareBase?: string; name?: string }) => {
      const { markdown } = readSource(args);
      const loaded = loadTree(markdown);
      const base = (args.shareBase || DEFAULT_SHARE_BASE).replace(/#.*$/, '').replace(/\/?$/, '/');
      const link = `${base}#${encodeMarkdownToUrlFragment(markdown, args.name || loaded.name)}`;
      return json({ link, length: link.length });
    }),
  );
}
