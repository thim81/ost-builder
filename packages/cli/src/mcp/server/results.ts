// IMPORTANT: stdout is the MCP protocol channel. Never console.log in the MCP modules (use console.error).

export type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

export const text = (value: string): ToolResult => ({ content: [{ type: 'text', text: value }] });

export const json = (value: unknown): ToolResult => text(JSON.stringify(value, null, 2));

export const fail = (error: unknown): ToolResult => ({
  content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }],
  isError: true,
});

/** Run a handler and convert thrown errors into MCP tool errors. */
export function safe<A>(handler: (args: A) => Promise<ToolResult> | ToolResult) {
  return async (args: A): Promise<ToolResult> => {
    try {
      return await handler(args);
    } catch (error) {
      return fail(error);
    }
  };
}
