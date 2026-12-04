import fs from 'node:fs';
import path from 'node:path';
import { loadSession } from './config/session.js';
import { getMappedId, upsertMappedId } from './config/mapping.js';
import { apiFetch, resolveApiBase } from './http/client.js';

export const DEFAULT_SHARE_BASE = 'https://ost-builder.trinixlabs.dev/';

export type ShareVisibility = 'public' | 'private';
export type ShareItem = {
  id: string;
  name?: string | null;
  visibility: ShareVisibility;
  status: 'active' | 'expired' | 'deleted';
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  link: string;
};

export type SharePayload = {
  id: string;
  name?: string | null;
  visibility: ShareVisibility;
  status?: 'active' | 'expired';
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
  markdown: string;
  collapsedIds?: string[];
  settings?: unknown;
  isOwner: boolean;
};

export function getAuthenticatedSession(): { apiBase: string } {
  const session = loadSession();
  if (!session?.accessToken) {
    throw new Error('Not logged in. Run: ost-builder auth login github');
  }
  return { apiBase: resolveApiBase(session.apiBase) };
}

export function extractTreeName(markdown: string): string {
  const first = markdown.split('\n')[0]?.trim() || '';
  if (first.startsWith('# ')) {
    const value = first.slice(2).trim();
    if (value) return value;
  }
  return 'My Opportunity Solution Tree';
}

export function parseShareId(input: string): string {
  try {
    const url = new URL(input);
    const match = url.pathname.match(/\/s\/([^/]+)/);
    if (match?.[1]) return match[1];
  } catch {
    // noop
  }
  return input;
}

export function mapAccessInput(value: string | boolean | undefined): ShareVisibility | null {
  if (!value || typeof value !== 'string') return null;
  if (value === 'only-me') return 'private';
  if (value === 'anyone-with-link') return 'public';
  return null;
}

export function sanitizeFileName(value: string): string {
  const cleaned = (value || 'ost')
    // Control characters are intentionally stripped from file names.
    // oxlint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'ost';
  return cleaned;
}

export async function listShares(apiBase: string, page: number, pageSize: number) {
  return apiFetch<{ items: ShareItem[]; page: number; pageSize: number; total: number }>(
    `/api/share/store?page=${page}&pageSize=${pageSize}`,
    { method: 'GET' },
    { apiBase },
  );
}

export async function getShare(apiBase: string, id: string) {
  return apiFetch<SharePayload>(
    `/api/share/store/${encodeURIComponent(id)}`,
    { method: 'GET' },
    { apiBase },
  );
}

export async function setVisibility(apiBase: string, id: string, visibility: ShareVisibility) {
  await apiFetch(
    `/api/share/store/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify({ visibility }) },
    { apiBase },
  );
}

export async function uploadFile(
  apiBase: string,
  cwd: string,
  file: string,
  options: {
    id?: string;
    name?: string;
    access?: ShareVisibility;
    ttl?: number;
  },
): Promise<{ id: string; link?: string; created: boolean }> {
  const abs = path.resolve(cwd, file);
  if (!fs.existsSync(abs)) throw new Error(`Markdown file not found: ${abs}`);
  const markdown = fs.readFileSync(abs, 'utf8');
  const name = options.name || extractTreeName(markdown);
  const mapped = getMappedId(cwd, file);
  let id = options.id || mapped || undefined;

  if (id) {
    try {
      await apiFetch(
        `/api/share/store/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ markdown, name }),
        },
        { apiBase },
      );

      if (options.access) {
        await apiFetch(
          `/api/share/store/${encodeURIComponent(id)}`,
          { method: 'PATCH', body: JSON.stringify({ visibility: options.access }) },
          { apiBase },
        );
      }
      if (options.ttl) {
        await apiFetch(
          `/api/share/store/${encodeURIComponent(id)}/extend`,
          { method: 'POST', body: JSON.stringify({ ttlDays: options.ttl }) },
          { apiBase },
        );
      }

      upsertMappedId(cwd, apiBase, file, { id, lastUploadedAt: Date.now(), name });
      return { id, created: false };
    } catch (error) {
      const err = error as Error & { status?: number };
      if (err.status !== 404) throw error;
      id = undefined;
    }
  }

  const created = await apiFetch<{ id: string; link: string }>(
    '/api/share/store',
    {
      method: 'POST',
      body: JSON.stringify({
        markdown,
        name,
        visibility: options.access || 'private',
        ttlDays: options.ttl || 30,
      }),
    },
    { apiBase },
  );

  upsertMappedId(cwd, apiBase, file, { id: created.id, lastUploadedAt: Date.now(), name });
  return { id: created.id, link: created.link, created: true };
}
