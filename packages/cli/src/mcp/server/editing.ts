import fs from 'node:fs';
import {
  countNodes,
  isLossyRewrite,
  loadTree,
  renderTreeWithPreamble,
  splitPreamble,
  toOutline,
  type LoadedTree,
} from '../treeOps.js';
import { readSource } from './files.js';
import { json, type ToolResult } from './results.js';

export function summarize(loaded: LoadedTree) {
  return { name: loaded.name, counts: countNodes(loaded.tree), outline: toOutline(loaded.tree) };
}

/** Copy the file next to itself before an edit that would drop content. Never overwrites a backup. */
function backUp(abs: string): string {
  let target = `${abs}.bak`;
  if (fs.existsSync(target)) target = `${abs}.${Date.now()}.bak`;
  fs.copyFileSync(abs, target);
  return target;
}

/**
 * Load, mutate, then write back to the file (or just return the markdown when inline).
 * The title and any intro text before the first card are kept verbatim. If the file holds other
 * content the tree cannot represent (extra headings, text between cards, ...), it is saved to a
 * .bak file first and a warning is returned.
 */
export function edit(
  args: { file?: string; markdown?: string },
  mutate: (loaded: LoadedTree) => Record<string, unknown>,
): ToolResult {
  const source = readSource(args);
  const loaded = loadTree(source.markdown);
  const lossy = isLossyRewrite(source.markdown);
  const info = mutate(loaded);
  const markdown = renderTreeWithPreamble(loaded, splitPreamble(source.markdown));

  let backup: string | null = null;
  if (source.abs) {
    if (lossy) backup = backUp(source.abs);
    fs.writeFileSync(source.abs, markdown, 'utf8');
  }

  const warning = lossy
    ? `The markdown contained content that is not part of the tree (for example extra #/###### headings or text between cards) and was normalized on save.${
        backup
          ? ` The original was saved to ${backup}.`
          : ' Inline markdown was not saved anywhere, so keep your original.'
      }`
    : undefined;

  return json({
    ...info,
    saved: source.abs ?? null,
    backup,
    warning,
    markdown: source.abs ? undefined : markdown,
    ...summarize(loaded),
  });
}
