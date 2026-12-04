import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';

// IMPORTANT: never console.log in the MCP modules (use console.error).

/**
 * Exposes agent skills (`<skill>/SKILL.md` + supporting files) as MCP resources, following the
 * FastMCP `SkillsProvider` convention:
 *
 *   skill://<name>/SKILL.md      the main skill file
 *   skill://<name>/_manifest     JSON listing of every file (path, size, sha256)
 *   skill://<name>/<path>        supporting files (resource template)
 */

export const SKILL_FILE = 'SKILL.md';
export const MANIFEST = '_manifest';
const SKILL_MIME = 'text/markdown';

export type SkillFile = { path: string; size: number; hash: string };
export type Skill = { name: string; description: string; dir: string; files: SkillFile[] };

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * Bundled copy (`packages/cli/skills`, created by `npm run copy-skills` before publish) first, then
 * the repo-root `skills/` folder so dev and tests work without a build step.
 */
export function defaultSkillsDirs(): string[] {
  return [path.resolve(here, '../../../skills'), path.resolve(here, '../../../../../skills')];
}

/** Read a scalar `key: value` from the YAML frontmatter (the skills only use single-line scalars). */
function frontmatterValue(markdown: string, key: string): string | undefined {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!match) return undefined;
  const line = match[1].split(/\r?\n/).find((l) => l.startsWith(`${key}:`));
  return line?.slice(key.length + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
}

function listFiles(root: string, dir = root): SkillFile[] {
  const files: SkillFile[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(root, full));
    else if (entry.isFile()) {
      const buf = fs.readFileSync(full);
      files.push({
        path: path.relative(root, full).split(path.sep).join('/'),
        size: buf.length,
        hash: `sha256:${crypto.createHash('sha256').update(buf).digest('hex')}`,
      });
    }
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** Discover skills: every direct subfolder of `skillsDir` that contains a SKILL.md. */
export function discoverSkills(skillsDir: string): Skill[] {
  if (!fs.existsSync(skillsDir)) return [];
  const skills: Skill[] = [];
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(skillsDir, entry.name);
    const skillFile = path.join(dir, SKILL_FILE);
    if (!fs.existsSync(skillFile)) continue;
    const text = fs.readFileSync(skillFile, 'utf8');
    skills.push({
      name: entry.name,
      description: frontmatterValue(text, 'description') ?? `Skill ${entry.name}`,
      dir,
      files: listFiles(dir),
    });
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

/** Resolve a request path inside a skill dir; null if it escapes the folder. */
function safeResolve(skill: Skill, relPath: string): string | null {
  const full = path.resolve(skill.dir, relPath);
  return full.startsWith(skill.dir + path.sep) ? full : null;
}

const textResource = (uri: URL, text: string, mimeType: string) => ({
  contents: [{ uri: uri.href, mimeType, text }],
});

const mimeFor = (file: string) =>
  file.endsWith('.md') ? SKILL_MIME : file.endsWith('.json') ? 'application/json' : 'text/plain';

export function registerSkills(
  server: McpServer,
  skillsDirs: string[] = defaultSkillsDirs(),
): void {
  const skillsDir = skillsDirs.find((d) => fs.existsSync(d));
  const skills = skillsDir ? discoverSkills(skillsDir) : [];
  if (skills.length === 0) return;
  const byName = new Map(skills.map((s) => [s.name, s]));

  for (const skill of skills) {
    server.registerResource(
      `skill-${skill.name}`,
      `skill://${skill.name}/${SKILL_FILE}`,
      { title: skill.name, description: skill.description, mimeType: SKILL_MIME },
      (uri) => textResource(uri, fs.readFileSync(path.join(skill.dir, SKILL_FILE), 'utf8'), SKILL_MIME),
    );
    server.registerResource(
      `skill-${skill.name}-manifest`,
      `skill://${skill.name}/${MANIFEST}`,
      {
        title: `${skill.name} manifest`,
        description: `File listing (path, size, sha256) for the ${skill.name} skill.`,
        mimeType: 'application/json',
      },
      (uri) =>
        textResource(
          uri,
          JSON.stringify({ skill: skill.name, description: skill.description, files: skill.files }, null, 2),
          'application/json',
        ),
    );
  }

  // Supporting files (references/, agents/, ...) via a template, like FastMCP's "template" mode.
  server.registerResource(
    'skill-file',
    new ResourceTemplate('skill://{skill}/{+path}', {
      list: () => ({
        resources: skills.flatMap((s) =>
          s.files
            .filter((f) => f.path !== SKILL_FILE)
            .map((f) => ({
              uri: `skill://${s.name}/${f.path}`,
              name: `${s.name}/${f.path}`,
              mimeType: mimeFor(f.path),
            })),
        ),
      }),
    }),
    {
      title: 'Skill supporting file',
      description: 'Any supporting file of a skill, e.g. skill://<name>/references/<file>.md',
      mimeType: 'text/plain',
    },
    (uri, vars) => {
      const skill = byName.get(String(vars.skill));
      const rel = String(vars.path);
      const full = skill && safeResolve(skill, rel);
      if (!skill || !full || !skill.files.some((f) => f.path === rel)) {
        throw new Error(`Unknown skill file: ${uri.href}`);
      }
      return textResource(uri, fs.readFileSync(full, 'utf8'), mimeFor(rel));
    },
  );
}
