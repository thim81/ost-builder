---
name: opportunity-solution-tree-builder
description: Create and edit Opportunity Solution Trees (OST) in ost-builder Markdown. Use when users ask how to create an Opportunity Solution Trees, format OST Markdown, convert a tree to Markdown, nest sub-goals or sub-opportunities, validate headings/status/metrics syntax, or troubleshoot why ost-builder is not parsing a tree correctly.
---

# Opportunity Solution Tree Builder

## Overview
Create Opportunity Solution Trees by writing structured Markdown headings with type prefixes, optional status tags, descriptions, and outcome metrics. Use this skill to explain or generate valid  Opportunity Solution Trees Markdown for ost-builder.

## Quick Start
Use these heading levels and prefixes:
- `## [Outcome]` for the main outcome
- `### [Opportunity]` for opportunities
- `#### [Solution]` for solutions
- `##### [Experiment]` for experiments

Optional sub-levels (outcomes and opportunities only): keep the same heading level and add one `>` per extra depth after the hashes:
- `## > [Outcome]` for a sub-goal
- `### > [Opportunity]` for a sub-opportunity (`### >> [Opportunity]` nests one level deeper)

Full nesting rules: `references/ost-markdown.md`.

Optional status suffix (end of heading): `@on-track | @at-risk | @next | @done | @none`

Outcome metrics (only for outcomes):
- `- start: <number>`
- `- current: <number>`
- `- target: <number>`

## Use The MCP Tools When Available
If the `ost-builder` MCP server is connected in your client (tools named `ost_*`), prefer it over hand-editing Markdown:
- `ost_create_tree` to start, then `ost_add_node` for opportunities, solutions, experiments (and sub-goals / sub-opportunities by nesting an outcome under an outcome or an opportunity under an opportunity).
- `ost_get_tree` before editing an existing file; `ost_update_node`, `ost_move_node`, `ost_delete_node` to change it. Address nodes by title path (`"Grow MAU > Users churn early"`) or by id from `ost_get_tree`.
- `ost_validate_tree` after larger changes and fix errors; treat warnings as coaching prompts (missing metrics, opportunities without solutions, solutions without experiments).
- `ost_share_link` to give the user a link that opens the tree in the web app.
- `ost_library_list|download|upload|set_access` for the cloud Library. These need the user to run `npx ost-builder auth login github` once. Ask before using `anyone-with-link` (it makes the tree public) and before deleting a node that has children.
- Use absolute paths for `file`.

If the tools are not available (for example in a chat that cannot run local MCP servers, such as ChatGPT), write the Markdown directly as described below and give the user the file or a share link. To set the server up in an MCP client that can run local stdio servers (Claude Desktop, Claude Code, Codex, ...), register the command `npx -y ost-builder mcp` in that client's MCP config and restart it. See the README for per-client snippets.

## Visualize In The Web App
To visualize an OST, open `https://ost-builder.trinixlabs.dev/` and either:
- Paste your Markdown directly into the Markdown editor, or
- Upload your Markdown file if the upload option is available in the UI.
- Use the CLI to generate a share link and open the app:
  - `npx ost-builder your-file.md` (defaults to `--show`)
  - Options: `--show`, `--share`, `--share-base <url>`, `--format <json|markdown>`, `--pretty`, `--name <name>`

## Markdown Rules
- One card per heading line.
- Description text goes on the lines immediately below a heading.
- Keep child cards nested by heading level (Outcome > Opportunity > Solution > Experiment).
- Nest an opportunity under an opportunity with `>` markers, never by changing its heading level. Write a parent's solutions before its sub-opportunities (see the reference).
- Use blank lines between cards for readability.
- Status must appear at the very end of the heading line.
- Metrics are only read for Outcome cards.

## Example (Minimal)
```markdown
## [Outcome] Grow MAU to 120k @next
- start: 50
- current: 80
- target: 120

### [Opportunity] Improve onboarding
Reduce friction in the flow.

#### [Solution] Add questions to increase motivation

##### [Experiment] Test motivational copy variants
```

## Example (Sub-Goals and Sub-Opportunities)
```markdown
## [Outcome] Grow MAU to 120k
## > [Outcome] Improve activation to 40%

### [Opportunity] Users churn early
#### [Solution] Welcome email series
### > [Opportunity] Onboarding is confusing
#### [Solution] Guided tour
##### [Experiment] Tour vs. no tour
### >> [Opportunity] Step 3 has high drop-off
### > [Opportunity] No habit loop
```
Here `Users churn early` has the solution `Welcome email series` and two sub-opportunities; `Onboarding is confusing` has the solution `Guided tour` and the sub-opportunity `Step 3 has high drop-off`. Both opportunities belong to the sub-goal `Improve activation to 40%`.

## Example (Full Tree)
```markdown
## [Outcome] Improve activation to 40% by Q2 @on-track
Increase successful onboarding completions.
- start: 22
- current: 31
- target: 40

### [Opportunity] Reduce friction in signup
Remove confusing steps and delays.

#### [Solution] Social sign-on
Allow Google and Apple sign-in.

##### [Experiment] Measure conversion lift
Compare social sign-on vs. email-only.

#### [Solution] Better error messaging
Make validation errors clear and actionable.

##### [Experiment] A/B test error copy
Test concise vs. detailed error messages.

### [Opportunity] Improve first-session value
Help users reach an “aha” moment fast.

#### [Solution] Guided checklist
Surface a 3-step activation checklist.

##### [Experiment] Checklist completion rate
Measure completion and activation impact.
```

## References
- For the full syntax and patterns, read `references/ost-markdown.md`.
