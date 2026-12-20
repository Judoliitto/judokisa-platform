# Judokisa

The competition site of the Finnish Judo Federation (Suomen Judoliitto), [judokisa.fi](https://judokisa.fi): competition calendar, registrations, referee recruitment, real-time results from JudoShiai, video, info pages and competitor records.

This is a new implementation, built by volunteers on serverless AWS in the EU. The repository holds the requirements and specifications, and the code built from them so far.

## Where to start

| Document | What it is |
|---|---|
| [specs/requirements/](specs/requirements/README.md) | What the system does and why |
| [specs/README.md](specs/README.md) | Specifications: index, conventions, status |
| [specs/open-questions.md](specs/open-questions.md) | Domain rules still to be confirmed |
| [specs/ux-brief.md](specs/ux-brief.md) | Users, design principles and user flows |
| [AGENTS.md](AGENTS.md) | Working rules for contributors and coding agents |

## Run it locally

You need:

- Node.js 24 or newer (see `.node-version`);
- pnpm (`npm install -g pnpm`; the version is pinned in `package.json`);
- a container runtime with Compose: Docker Desktop, OrbStack or Podman, running.

From a fresh clone:

```bash
pnpm bootstrap
```

```bash
pnpm dev
```

`pnpm bootstrap` checks the versions, installs dependencies, creates `.env.local`, starts PostgreSQL and Mailpit in containers, and migrates and seeds the database with the sample data. It is safe to run again. `pnpm dev` starts the API and the web app with hot reload and prints their addresses:

| What | Address |
|---|---|
| Web app (Finnish; English from the header) | http://localhost:5173 |
| API | http://localhost:3000/api/v1, e.g. `/api/v1/competitions` |
| Mailpit inbox (outgoing email) | http://localhost:8025 |
| PostgreSQL | `localhost:5432`, connection string in `.env.local` |

Stop `pnpm dev` with Ctrl+C. Other useful commands:

| Command | When |
|---|---|
| `pnpm stack:down` | Stop the containers; data is kept. Add `--volumes` to delete it |
| `pnpm db:reset` | The database is out of step after switching branches: drop, migrate and seed again |
| `pnpm test` / `pnpm test:integration` | Unit tests / tests against the local PostgreSQL |
| `pnpm check` | Everything CI's first job checks; run before opening a pull request |

Ports can be changed in `.env.local`. The full command list is in [AGENTS.md](AGENTS.md#commands).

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

- **Names and logos:** the Suomen Judoliitto name and logo are the federation's marks, used with its permission, and are **not** covered by either licence — see [TRADEMARKS.md](TRADEMARKS.md).

By contributing, you agree your contribution is licensed under the project's licences.
