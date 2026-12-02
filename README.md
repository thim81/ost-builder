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

## AI Skill for Claude and ChatGPT

If you are using Claude or ChatGPT, you can use the `opportunity-solution-tree-builder` skill to generate an Opportunity Solution Tree from scratch.
After installing, you can ask things like “Create an Opportunity Solution Tree in Markdown for X,” or “Update my OST headings and status tags.”

Install the skill:

```bash
npx skills add https://github.com/thim81/ost-builder/skills --skill opportunity-solution-tree-builder
```

## Experimental: WebMCP (let an AI agent edit the open tree)

OST Builder exposes the tree to in-browser AI agents through [WebMCP](https://developer.chrome.com/docs/ai/webmcp), a proposed web standard that is still in an origin trial. It is purely opt-in: where the browser has no WebMCP, nothing happens. Your data stays in your browser.

Tools: `get_tree`, `get_share_link`, `add_card`, `update_card`, `move_card`, `convert_to_sub`, `convert_to_regular`, plus two destructive ones, `delete_card` and `set_markdown`. Destructive tools always ask you to confirm in a dialog, and a backup of the current tree is saved to your Library first (look for "Before agent …"). Declining changes nothing.

**Enable WebMCP in Chrome** (149 or later): open `chrome://flags/#enable-webmcp-testing`, enable it and relaunch. You can inspect the registered tools in DevTools → Application → WebMCP.

**Connect Claude**

- The Claude in Chrome extension does not discover WebMCP tools by itself yet.
- With Claude Code, add the Chrome DevTools MCP server, then ask Claude to list and run the page's WebMCP tools while the OST Builder tab is open:

  ```bash
  claude mcp add chrome-devtools --scope user -- npx -y chrome-devtools-mcp@latest --categoryExperimentalWebmcp --chromeArg=--enable-features=WebMCP
  ```

  Chrome 150 or later needs the `--enable-features=WebMCP` flag. Without it the tool list is silently empty.
- Browser-bridge extensions such as [WebClaw](https://github.com/kuroko1t/webclaw) can also forward WebMCP tools to Claude Desktop or any MCP client.

**Connect ChatGPT**

- Support is changing quickly and I could not confirm it from OpenAI's own documentation. Third-party trackers report that the ChatGPT desktop app's built-in browser can call page-registered tools ("site tools"), and that workspace admins may need to allow it. Check your ChatGPT settings for it.
- Otherwise, use a bridge extension that exposes your browser session as a local MCP server, as described above for Claude.

Since the standard is changing, tool names and client support may change too.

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
