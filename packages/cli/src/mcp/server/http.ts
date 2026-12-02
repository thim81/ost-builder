import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { buildServer, VERSION } from './index.js';

// IMPORTANT: never console.log in the MCP modules (use console.error).

export const DEFAULT_HTTP_PORT = 3333;
export const MCP_PATH = '/mcp';
const HOST = '127.0.0.1';
const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

function hostnameOf(hostHeader: string): string {
  // "localhost:3333" -> "localhost", "[::1]:3333" -> "[::1]"
  if (hostHeader.startsWith('[')) return hostHeader.slice(0, hostHeader.indexOf(']') + 1);
  return hostHeader.split(':')[0];
}

/**
 * There is no token, so the only protection is "local only": the server binds to 127.0.0.1 and
 * rejects requests whose Host or Origin is not a local name. That blocks DNS-rebinding and
 * cross-site requests from web pages in the user's browser.
 */
export function isLocalRequest(req: http.IncomingMessage): boolean {
  const host = req.headers.host;
  if (!host || !LOCAL_HOSTNAMES.has(hostnameOf(host))) return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (!LOCAL_HOSTNAMES.has(new URL(origin).hostname)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

const sendJson = (res: http.ServerResponse, status: number, body: unknown, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
};

const jsonRpcError = (message: string) => ({
  jsonrpc: '2.0',
  error: { code: -32000, message },
  id: null,
});

async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  if (!isLocalRequest(req)) {
    return sendJson(res, 403, jsonRpcError('Forbidden: only local requests are allowed.'));
  }
  const pathname = (req.url || '').split('?')[0];
  if (pathname !== MCP_PATH) {
    return sendJson(res, 404, jsonRpcError(`Not found. The MCP endpoint is ${MCP_PATH}.`));
  }
  if (req.method !== 'POST') {
    // Stateless mode: no server-initiated streams and no sessions to delete.
    return sendJson(res, 405, jsonRpcError('Method not allowed. Use POST.'), { Allow: 'POST' });
  }

  // Stateless: a fresh server + transport per request (what the SDK requires for this mode).
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res);
}

export type RunningHttpServer = { port: number; url: string; close: () => Promise<void> };

/** Start the local-only Streamable HTTP MCP server. Pass port 0 to pick a free port. */
export function startMcpHttp(port: number = DEFAULT_HTTP_PORT): Promise<RunningHttpServer> {
  const httpServer = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      console.error('MCP HTTP error:', error);
      if (!res.headersSent) sendJson(res, 500, jsonRpcError('Internal server error.'));
      else res.end();
    });
  });

  return new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, HOST, () => {
      const actual = (httpServer.address() as AddressInfo).port;
      resolve({
        port: actual,
        url: `http://${HOST}:${actual}${MCP_PATH}`,
        close: () =>
          new Promise<void>((done) => {
            httpServer.close(() => done());
            httpServer.closeAllConnections?.();
          }),
      });
    });
  });
}

export async function runMcpHttp(port: number = DEFAULT_HTTP_PORT): Promise<void> {
  const running = await startMcpHttp(port);
  console.error(
    `ost-builder MCP server v${VERSION} listening on ${running.url} (local only, no auth)`,
  );
}
