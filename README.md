# Judokisa

The competition site of the Finnish Judo Federation (Suomen Judoliitto), [judokisa.fi](https://judokisa.fi): competition calendar, registrations, referee recruitment, real-time results from JudoShiai, video, info pages and competitor records.

This is a new implementation, built by volunteers on serverless AWS in the EU. The repository currently holds the requirements and specifications; code is added here as it is built.

## Where to start

| Document | What it is |
|---|---|
| [specs/requirements/](specs/requirements/README.md) | What the system does and why |
| [specs/README.md](specs/README.md) | Specifications: index, conventions, status |
| [specs/open-questions.md](specs/open-questions.md) | Domain rules still to be confirmed |
| [specs/ux-brief.md](specs/ux-brief.md) | Users, design principles and user flows |
| [AGENTS.md](AGENTS.md) | Working rules for contributors and coding agents |

## Repository layout

| Folder | What it holds |
|---|---|
| [specs/](specs/) | Everything that says what to build: requirements, open questions, UX brief and design mockups, sample data, ADRs, specifications, and the machine-read contracts (`openapi.yaml`, `permissions.yaml`) |
| `apps/` | `api` (the `/api/v1` backend) and `web` (server-rendered pages and signed-in screens) |
| `packages/` | Shared code: `ui` (design system), `db` (migrations, retry wrapper), `authz` (authorization layer from `permissions.yaml`) |
| `tools/` | Development tools and checks |
| `.github/` | CI workflows, the review agent and issue templates |

## License

Copyright © 2026 the Judokisa contributors. Contributors keep the copyright to their contributions.

- **Code** and machine-read specification files: licensed under the EUPL, version 1.2 — see [LICENSE](LICENSE).
- **Documents** (Markdown and design files): [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — see [LICENSE-docs](LICENSE-docs).

By contributing, you agree your contribution is licensed under the project's licences.
