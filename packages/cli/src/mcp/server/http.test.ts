import http from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startMcpHttp, type RunningHttpServer } from './http.js';

let running: RunningHttpServer;

beforeEach(async () => {
  running = await startMcpHttp(0);
});

afterEach(async () => {
  await running.close();
});

const rawRequest = (opts: {
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  body?: string;
}) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: running.port,
        method: opts.method ?? 'POST',
        path: opts.path ?? '/mcp',
        headers: opts.headers,
      },
      (res) => {
        let body = '';
        res.on('data', (d) => (body += d));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('error', reject);
    req.end(opts.body);
  });

const initialize = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 't', version: '1' },
  },
});
const mcpHeaders = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
};

describe('MCP over HTTP', () => {
  it('binds to 127.0.0.1 and serves the tools through a real MCP client', async () => {
    expect(running.url).toBe(`http://127.0.0.1:${running.port}/mcp`);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(running.url)));

    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain('ost_create_tree');

    const result = (await client.callTool({
      name: 'ost_create_tree',
      arguments: { name: 'T', outcome: 'Goal' },
    })) as { content: { text: string }[] };
    expect(JSON.parse(result.content[0].text).markdown).toContain('## [Outcome] Goal');
    await client.close();
  });

  it('rejects requests whose Host is not a local name (DNS rebinding)', async () => {
    const res = await rawRequest({
      headers: { ...mcpHeaders, Host: 'evil.example.com' },
      body: initialize,
    });
    expect(res.status).toBe(403);
  });

  it('rejects requests from a non-local browser Origin', async () => {
    const res = await rawRequest({
      headers: { ...mcpHeaders, Origin: 'https://evil.example.com' },
      body: initialize,
    });
    expect(res.status).toBe(403);
  });

  it('accepts a local browser Origin', async () => {
    const res = await rawRequest({
      headers: { ...mcpHeaders, Origin: `http://localhost:${running.port}` },
      body: initialize,
    });
    expect(res.status).toBe(200);
  });

  it('only serves POST on /mcp', async () => {
    expect((await rawRequest({ method: 'GET', headers: mcpHeaders })).status).toBe(405);
    expect(
      (await rawRequest({ path: '/other', headers: mcpHeaders, body: initialize })).status,
    ).toBe(404);
  });
});
