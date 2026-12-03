import { z } from 'zod';
import { CARD_STATUSES, CARD_TYPES } from '../treeOps.js';

export const FILE_HELP =
  'Path to an OST markdown file (.md). Use an absolute path; relative paths resolve against the server working directory.';
export const REF_HELP =
  'Node reference: an id from ost_get_tree, a title path like "Grow MAU > Users churn early", or a bare title if unique.';

export const metricsSchema = z
  .object({ start: z.number(), current: z.number(), target: z.number() })
  .describe('Outcome metrics. Only valid on outcomes.');
export const typeSchema = z.enum(CARD_TYPES as [string, ...string[]]);
export const statusSchema = z.enum(CARD_STATUSES as [string, ...string[]]);

/** Shared input shape for tools that operate on either a file or inline markdown. */
export const sourceShape = {
  file: z.string().optional().describe(`${FILE_HELP} The file is updated in place.`),
  markdown: z
    .string()
    .optional()
    .describe(
      'Inline OST markdown instead of a file. The updated markdown is returned, not saved.',
    ),
};
