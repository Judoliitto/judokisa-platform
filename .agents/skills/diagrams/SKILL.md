---
name: diagrams
description: Draw or update the architecture maps of the application (apps/README.md) and the infrastructure (infra/README.md) from the code, as small Mermaid diagrams with a table. Use after a change that adds, removes or reconnects a part of the system, or when asked for an architecture diagram (e.g. "/diagrams app", "/diagrams infra" in Claude Code, "$diagrams app" in Codex).
---

# Draw the architecture maps

A map helps a person who is new to a part of the system to understand it in about two minutes. Agents use its table to find the code. The argument is `app`, `infra` or both. Without one, update the maps that the current change affects.

| Map | File | Template |
|---|---|---|
| `app` | `apps/README.md` | [templates/application.md](templates/application.md) |
| `infra` | `infra/README.md`, section "What runs on staging" | [templates/infrastructure.md](templates/infrastructure.md) |

**The maps show what exists on `main` today.** What we aim for is in `specs/architecture.md` §2 to §4. Don't draw planned parts: name them in one line under the map, with a link.

## When a map changes

Update it in the same pull request as the change, when the change:
- adds, removes or renames a box;
- adds or removes an arrow, or changes what it carries;
- moves a boundary: who can reach a part, or which rights it has.

A new operation, screen, field or rule inside an existing box doesn't change a map. If nothing changed, say so and leave the file alone.

## Level of detail

Each map has two diagrams, and each diagram answers one question:

| Map | 1 | 2 |
|---|---|---|
| `app` | What runs, and what talks to what? | What happens to a request inside the API? |
| `infra` | What is in the AWS account, and who can reach it? | How does a change get there, and with which rights? |

- **A box** is something that runs, stores data or is outside our control. Inside the API it is a step, or a group of feature modules. Files, classes, tables, single operations and settings are too small.
- **At most 12 boxes in a diagram.** Above that, group boxes. If a group no longer explains itself, propose another diagram to Markus.
- **An arrow** goes from the part that starts the contact, and its label says what for, in at most about four words.
- **A frame** (`subgraph`) is a boundary that matters: a process, an account, a trust boundary.

## Steps

1. Read the current map and its template.
2. **Read the code, not other documents.** The template lists where each fact is. When a document and the code disagree, the code is right: draw it, and report the difference.
3. Edit the diagrams. Keep the names, order and direction of the boxes that didn't change, so that the diff shows only what did.
4. Edit the table under them. Every box we built has a row with a link to its code.
5. Check:
   - every box and arrow can be pointed to in the code or in the workflow. Remove the ones that can't;
   - every part of the code that fits "A box" is drawn or is in a group;
   - each diagram renders. If you can't render it yourself, look at the file on GitHub after the push;
   - its text is readable at the width of a GitHub page, in light and dark mode.
6. In the pull request, say in a sentence or two what changed in the picture. If the code showed something surprising, such as a dependency in the wrong direction, report it instead of tidying it away.

## Mermaid conventions

- `flowchart LR` for what runs and `flowchart TB` for steps in order.
- When every box in a frame has the same arrow, draw one arrow to or from the frame.
- Shapes: `([person or outside client])`, `[something that runs]`, `[(store of data)]`, `[[service outside our control]]`.
- `<br/>` for a second line in a box: what it is, or its technology. No third line.
- Solid arrows for calls and data. Dotted arrows (`-.->`) for rights and for things that only a person does.
- No colours, icons, `style`, `classDef` or `click`. They break in dark mode or on GitHub, and make diffs harder to read.
- IDs in lowercase, such as `api` and `db`, the same in every diagram.
- Plain words. Explain an AWS term in the table the first time.
- The repository is public: no account numbers, addresses that aren't public, or names of people.

A general-purpose model is enough.
