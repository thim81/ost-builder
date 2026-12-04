import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getMappedId } from '../../../config/mapping.js';
import {
  getAuthenticatedSession,
  getShare,
  listShares,
  mapAccessInput,
  parseShareId,
  sanitizeFileName,
  setVisibility,
  uploadFile,
} from '../../../library.js';
import { resolveMarkdownPath, writeNewMarkdownFile } from '../files.js';
import { json, safe } from '../results.js';
import { FILE_HELP } from '../schemas.js';

/**
 * Cloud Library tools. These need a session: run `npx ost-builder auth login github` once.
 */
export function registerLibraryTools(server: McpServer): void {
  // These need a session: run `npx ost-builder auth login github` once.

  server.registerTool(
    'ost_library_list',
    {
      title: 'List Library trees',
      description:
        'List the trees saved in your OST Builder Library (requires `ost-builder auth login github`).',
      inputSchema: {
        page: z.number().int().min(1).optional(),
        pageSize: z.number().int().min(1).max(100).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    safe(async ({ page, pageSize }: { page?: number; pageSize?: number }) => {
      const { apiBase } = getAuthenticatedSession();
      return json(await listShares(apiBase, page ?? 1, pageSize ?? 20));
    }),
  );

  server.registerTool(
    'ost_library_download',
    {
      title: 'Download Library tree',
      description:
        'Fetch a Library tree as markdown by id or share URL. Optionally save it to a .md file.',
      inputSchema: {
        idOrUrl: z.string().describe('Library id or a /s/<id> share URL.'),
        file: z.string().optional().describe(`${FILE_HELP} Omit to just return the markdown.`),
        overwrite: z.boolean().optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    safe(
      async ({
        idOrUrl,
        file,
        overwrite,
      }: {
        idOrUrl: string;
        file?: string;
        overwrite?: boolean;
      }) => {
        const { apiBase } = getAuthenticatedSession();
        const id = parseShareId(idOrUrl);
        const payload = await getShare(apiBase, id);
        const saved = file ? writeNewMarkdownFile(file, payload.markdown, overwrite) : null;
        return json({
          id,
          name: payload.name ?? sanitizeFileName(`ost-${id}`),
          visibility: payload.visibility,
          status: payload.status,
          isOwner: payload.isOwner,
          saved,
          markdown: payload.markdown,
        });
      },
    ),
  );

  server.registerTool(
    'ost_library_upload',
    {
      title: 'Upload tree to Library',
      description:
        "Upload a local OST .md file to your Library. Re-uploading the same file updates the same Library item (tracked in .ost-library.json next to the file's working directory). New items default to private.",
      inputSchema: {
        file: z.string().describe(FILE_HELP),
        id: z
          .string()
          .optional()
          .describe('Update this specific Library id instead of the mapped one.'),
        name: z.string().optional(),
        access: z.enum(['only-me', 'anyone-with-link']).optional(),
        ttlDays: z.union([z.literal(1), z.literal(7), z.literal(30), z.literal(90)]).optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    safe(
      async (args: {
        file: string;
        id?: string;
        name?: string;
        access?: string;
        ttlDays?: number;
      }) => {
        const { apiBase } = getAuthenticatedSession();
        const abs = resolveMarkdownPath(args.file);
        const result = await uploadFile(apiBase, path.dirname(abs), path.basename(abs), {
          id: args.id,
          name: args.name,
          access: mapAccessInput(args.access) ?? undefined,
          ttl: args.ttlDays,
        });
        return json({ ...result, link: result.link ?? `${apiBase}/s/${result.id}` });
      },
    ),
  );

  server.registerTool(
    'ost_library_set_access',
    {
      title: 'Set Library access',
      description:
        'Make a Library tree private ("only-me") or viewable by anyone with the link ("anyone-with-link"). "anyone-with-link" exposes the tree publicly, so confirm with the user first.',
      inputSchema: {
        idOrFile: z
          .string()
          .describe('Library id, share URL, or a local .md file that was uploaded before.'),
        access: z.enum(['only-me', 'anyone-with-link']),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    safe(
      async ({
        idOrFile,
        access,
      }: {
        idOrFile: string;
        access: 'only-me' | 'anyone-with-link';
      }) => {
        const { apiBase } = getAuthenticatedSession();
        let id = parseShareId(idOrFile);
        if (/\.(md|markdown)$/i.test(idOrFile)) {
          const abs = resolveMarkdownPath(idOrFile);
          const mapped = getMappedId(path.dirname(abs), path.basename(abs));
          if (!mapped)
            throw new Error(
              'No Library mapping for that file. Upload it first with ost_library_upload.',
            );
          id = mapped;
        }
        const visibility = mapAccessInput(access);
        if (!visibility) throw new Error('access must be "only-me" or "anyone-with-link".');
        await setVisibility(apiBase, id, visibility);
        return json({ id, visibility, link: `${apiBase}/s/${id}` });
      },
    ),
  );
}
