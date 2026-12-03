import fs from 'node:fs';
import path from 'node:path';

export function resolveMarkdownPath(file: string): string {
  const abs = path.resolve(process.cwd(), file);
  if (!/\.(md|markdown)$/i.test(abs)) {
    throw new Error(`Refusing to touch "${file}": only .md / .markdown files are allowed.`);
  }
  return abs;
}

export function readSource(args: { file?: string; markdown?: string }): {
  markdown: string;
  abs?: string;
} {
  if (args.file && args.markdown !== undefined) {
    throw new Error('Provide either "file" or "markdown", not both.');
  }
  if (args.file) {
    const abs = resolveMarkdownPath(args.file);
    if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
    return { markdown: fs.readFileSync(abs, 'utf8'), abs };
  }
  if (args.markdown !== undefined) return { markdown: args.markdown };
  throw new Error('Provide "file" (path to an OST .md file) or "markdown" (inline OST markdown).');
}

/** Write a new markdown file (creating folders), refusing to replace an existing one unless asked. */
export function writeNewMarkdownFile(file: string, markdown: string, overwrite?: boolean): string {
  const abs = resolveMarkdownPath(file);
  if (fs.existsSync(abs) && !overwrite) {
    throw new Error(`File exists: ${abs}. Pass overwrite: true to replace it.`);
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, markdown, 'utf8');
  return abs;
}
