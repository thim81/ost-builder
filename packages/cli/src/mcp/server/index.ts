import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerLibraryTools } from './tools/libraryTools.js';
import { registerSkills } from './skills.js';
import { registerLocalTools } from './tools/localTools.js';

// IMPORTANT: stdout is the MCP protocol channel. Never console.log in the MCP modules (use console.error).

export const VERSION = '1.0.0';

export function buildServer(): McpServer {
  const server = new McpServer({ name: 'ost-builder', version: VERSION });
  registerLocalTools(server);
  registerLibraryTools(server);
  registerSkills(server);
  return server;
}

export async function runMcp(): Promise<void> {
  const server = buildServer();
  await server.connect(new StdioServerTransport());
  console.error(`ost-builder MCP server v${VERSION} running on stdio`);
}
