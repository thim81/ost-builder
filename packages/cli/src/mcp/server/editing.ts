import fs from 'node:fs';
import { countNodes, loadTree, renderTree, toOutline, type LoadedTree } from '../treeOps.js';
import { readSource } from './files.js';
import { json, type ToolResult } from './results.js';

export function summarize(loaded: LoadedTree) {
  return { name: loaded.name, counts: countNodes(loaded.tree), outline: toOutline(loaded.tree) };
}

/** Load, mutate, then write back to the file (or just return the markdown when inline). */
export function edit(
  args: { file?: string; markdown?: string },
  mutate: (loaded: LoadedTree) => Record<string, unknown>,
): ToolResult {
  const source = readSource(args);
  const loaded = loadTree(source.markdown);
  const info = mutate(loaded);
  const markdown = renderTree(loaded);
  if (source.abs) fs.writeFileSync(source.abs, markdown, 'utf8');
  return json({
    ...info,
    saved: source.abs ?? null,
    markdown: source.abs ? undefined : markdown,
    ...summarize(loaded),
  });
}
