# Opportunity Solution Tree Builder

A fast, markdown-first Opportunity Solution Tree (OST) builder for product teams. Write plain Markdown, see a beautiful tree instantly, and share it with a single link.

## Demo

Live demo: [https://ost-builder.trinixlabs.dev](https://ost-builder.trinixlabs.dev)

![OST Builder](https://ost-builder.trinixlabs.dev/screenshots/ost-builder-showcase.png)

## Features

- Markdown‑first editing with instant tree visualization
- Sub-goals and sub-opportunities, nested with `>` markers (e.g. `### > [Opportunity] Title`)
- Shareable links (no account required)
- Export to PNG
- Works well with AI assistants & LLMs like Claude and ChatGPT
- Built‑in templates and examples
- Horizontal or vertical layouts
- Compact or full card density
- Privacy - All data is stored only in your browser

## CLI

If you are working with your markdown file on your laptop, you can use the CLI to quickly visualise it in your browser or to generate a shareable link.
Or convert it to JSON format or print the structured tree locally.

Examples:

- View the Opportunity tree in your browser: `npx ost-builder ./my-tree.md`
- Generate a shareable link: `npx ost-builder ./my-tree.md --share`
- Output Opportunity tree as JSON: `npx ost-builder ./my-tree.md --format json --pretty`
- Output Opportunity tree as Markdown: `npx ost-builder ./my-tree.md --format markdown`

Cloud Library examples:

- Login with GitHub: `npx ost-builder auth login github`
- Check auth session: `npx ost-builder auth status`
- Browse cloud library (interactive): `npx ost-builder library browse`
- Upload markdown to library: `npx ost-builder library upload ./my-tree.md`
- Download by share id/url: `npx ost-builder library download <id-or-url> --out ./downloaded.md`
- Reuse/create cloud link for an item: `npx ost-builder library share ./my-tree.md --copy`
- Set access mode: `npx ost-builder library access <id-or-file> --anyone-with-link`

Notes:

- `library upload` defaults to `only-me` access unless explicitly overridden.
- File-to-cloud mapping is stored in `.ost-library.json` in your current working directory.

## MCP server

The CLI includes a local [MCP](https://modelcontextprotocol.io) server, so AI clients that can run local MCP servers (Claude Desktop, Claude Code, Codex, Cursor, ...) can build and edit OST markdown files with tools instead of rewriting them by hand. It runs on your machine over stdio; nothing is hosted. The command is always `npx -y ost-builder mcp`.

**Claude Desktop**: add it to `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS and restart Claude Desktop:

```json
{
  "mcpServers": {
    "ost-builder": {
      "command": "npx",
      "args": ["-y", "ost-builder", "mcp"]
    }
  }
}
```

**Claude Code**: `claude mcp add ost-builder -- npx -y ost-builder mcp`

**Codex**: add to `~/.codex/config.toml`:

```toml
[mcp_servers.ost-builder]
command = "npx"
args = ["-y", "ost-builder", "mcp"]
```

**ChatGPT**: ChatGPT connects to remote MCP servers, so this local stdio server is not available there. Use the skill below (or paste the markdown into the web app) instead.

Tools:

- Local: `ost_create_tree`, `ost_get_tree`, `ost_add_node`, `ost_update_node`, `ost_move_node`, `ost_delete_node`, `ost_validate_tree`, `ost_share_link`
- Cloud Library: `ost_library_list`, `ost_library_download`, `ost_library_upload`, `ost_library_set_access`

Skills are exposed as MCP resources (same convention as FastMCP's skills provider), so clients can read them without installing anything:

- `skill://<name>/SKILL.md`: the main skill file
- `skill://<name>/_manifest`: JSON listing of the skill's files (path, size, sha256)
- `skill://<name>/<path>`: supporting files, e.g. `skill://opportunity-solution-tree-builder/references/ost-markdown.md`

The Library tools reuse the CLI login. Run `npx ost-builder auth login github` once in a terminal; the MCP server never handles your credentials itself. Files are only read and written when they end in `.md` or `.markdown`. Combine it with the skill below for best results.

## AI Skill for Claude and ChatGPT

If you are using Claude or ChatGPT, you can use the `opportunity-solution-tree-builder` skill to generate an Opportunity Solution Tree from scratch.
After installing, you can ask things like “Create an Opportunity Solution Tree in Markdown for X,” or “Update my OST headings and status tags.”

Install the skill:

```bash
npx skills add https://github.com/thim81/ost-builder/skills --skill opportunity-solution-tree-builder
```

## Why ost-builder for product teams?

Many product managers are familiar with Opportunity Solution Trees through Teresa Torres’ _Continuous Discovery Habits_, but applying them in practice can still be challenging. While the concept is powerful, working with templates and slides (like Miro or decks) often feels time‑consuming tweaking to make it look good when all you want is a clear, readable OST.

The goal was to have a visual tool, something lightweight and fast, allowing PMs to focus on thinking about the Opportunities & Solutions instead of the formatting.

With OST-builder, you can type Markdown or add Opportunities/Solutions directly, share it with teammates, and call it a day. And because it’s Markdown, it works great with AI assistants & LLMs like Claude or ChatGPT.

This project is open‑source and free — my small way to give back to the PM community. Feedback is very welcome.

## Who it’s for

- Product Managers practicing continuous discovery
- Product teams using Opportunity Solution Trees
- Anyone who prefers lightweight, text-first tools over whiteboards

## Credits & inspiration

- Teresa Torres — [Continuous Discovery Habits](https://www.producttalk.org/opportunity-solution-trees/?srsltid=AfmBOoo9x746sF6GqqhxUXkwwiRhomyqJi6tZqPM2AAFv_dE6z7VyOG3)
- Hustle Badger — [How to build an Opportunity Solution Tree](https://www.hustlebadger.com/what-do-product-teams-do/how-to-build-an-opportunity-solution-tree/)
