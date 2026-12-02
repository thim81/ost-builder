---
name: opportunity-solution-tree-builder
description: Create and edit Opportunity Solution Trees (OST) in ost-builder Markdown. Use when users ask how to create an Opportunity Solution Trees, format OST Markdown, convert a tree to Markdown, validate headings/status/metrics syntax, or troubleshoot why ost-builder is not parsing a tree correctly.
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

Optional sub-levels (outcomes and opportunities only): keep the same heading level and add one `>` per extra depth after the hashes. A card with `>` nests under the nearest preceding card of the same type:
- `## > [Outcome]` for a sub-goal
- `### > [Opportunity]` for a sub-opportunity (`### >> [Opportunity]` nests one level deeper)

Optional status suffix (end of heading): `@on-track | @at-risk | @next | @done | @none`

Outcome metrics (only for outcomes):
- `- start: <number>`
- `- current: <number>`
- `- target: <number>`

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
- The heading level sets the type; `>` markers only set depth within that type. Never change the heading level to nest an opportunity under an opportunity.
- A card belongs to the nearest preceding card with a shallower level (or same level and fewer `>`). Write a parent's solutions before its sub-opportunities, otherwise they attach to the last sub-opportunity.
- Only Outcome and Opportunity accept `>`; it is ignored on Solution and Experiment.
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
