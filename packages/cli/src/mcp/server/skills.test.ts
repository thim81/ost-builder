import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildServer } from './index.js';

const SKILL = 'opportunity-solution-tree-builder';
let client: Client;

beforeEach(async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await buildServer().connect(serverTransport);
  client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(clientTransport);
});

afterEach(async () => {
  await client.close();
});

const read = async (uri: string) => {
  const { contents } = await client.readResource({ uri });
  return contents[0] as { uri: string; mimeType?: string; text: string };
};

describe('skill resources', () => {
  it('lists SKILL.md and manifest resources per skill', async () => {
    const { resources } = await client.listResources();
    const uris = resources.map((r) => r.uri);
    expect(uris).toContain(`skill://${SKILL}/SKILL.md`);
    expect(uris).toContain(`skill://${SKILL}/_manifest`);
    expect(uris).toContain(`skill://${SKILL}/references/ost-markdown.md`);
  });

  it('reads the main skill file', async () => {
    const res = await read(`skill://${SKILL}/SKILL.md`);
    expect(res.mimeType).toBe('text/markdown');
    expect(res.text).toContain(`name: ${SKILL}`);
  });

  it('reads the manifest', async () => {
    const manifest = JSON.parse((await read(`skill://${SKILL}/_manifest`)).text);
    expect(manifest.skill).toBe(SKILL);
    expect(manifest.files.map((f: { path: string }) => f.path)).toContain('SKILL.md');
    expect(manifest.files[0].hash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('reads supporting files via the template', async () => {
    const res = await read(`skill://${SKILL}/references/ost-markdown.md`);
    expect(res.text.length).toBeGreaterThan(0);
  });

  it('rejects unknown files and path traversal', async () => {
    await expect(client.readResource({ uri: `skill://${SKILL}/nope.md` })).rejects.toThrow();
    await expect(
      client.readResource({ uri: `skill://${SKILL}/references/..%2F..%2F..%2Fpackage.json` }),
    ).rejects.toThrow();
  });
});
