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
| Mailpit inbox (outgoing email; needs `JUDOKISA_MAILPIT_URL`, which `pnpm bootstrap` writes) | http://localhost:8025 |
| PostgreSQL | `localhost:5432`, connection string in `.env.local` |

Stop `pnpm dev` with Ctrl+C. Change ports in `.env.local`.

### Commands

| Command | What it does |
|---|---|
| `pnpm install` | Installs dependencies |
| `pnpm check` | Everything CI's first job runs: type check, lint, format check, spec check, SQL subset lint, secret scanning, licence check and translations check. A change that fails it is not done |
| `pnpm format` | Formats the code with Prettier |
| `pnpm context AC-RES-001` | Print an AC and its verified rules or look up a rule directly with `pnpm context BR-RES-001`. Use `pnpm context --issue 657` to collect explicit AC and BR IDs from a GitHub issue body via authenticated `gh`. Literal references in delivery steps, operations and test files are navigation hints. Ranges and indirect links are not inferred. |
| `pnpm context --operation listCompetitionResults` | Read the path, method and permission. Add `--refs` for recursive local OpenAPI references. Run the offline lookup tests with `python3 -B scripts/test_context.py`. |
| `pnpm specs` | Spec check only (`python3 scripts/check-specs.py`): links, IDs, questions, permissions, API tables, index. Run it after every change under `specs/` |
| `pnpm licence-check` | Lists any dependency whose licence the policy in developer-experience.md §5.7 doesn't allow; agreed exceptions live in `tools/licence-exceptions.json` |
| `pnpm translations` | Translations check: every UI text key has Finnish and English, with the same placeholders, and every key the code uses exists |
| `pnpm bootstrap` | Takes a fresh clone to a running local stack: checks versions, installs, generates `.env.local`, starts PostgreSQL and Mailpit. Needs a container runtime (Docker, OrbStack or Podman). Safe to run again |
| `pnpm dev` | Starts every workspace package that has a `dev` script and prints the local addresses and debugger ports |
| `pnpm stack:down` | Stops the local containers (`--volumes` also deletes the local data) |
| `pnpm db:migrate` | Applies new migrations from `packages/db/migrations` (one DDL statement per file) |
| `pnpm db:seed` | Loads `packages/db/seed` (data copied from sample-data.md), and imports the results of Turun Syysjudo 2026; refused in staging, where the deploy loads both, and in production |
| `pnpm db:reset` | Drops the local tables, migrates and seeds again: the fix for schema drift between branches. Local only |
| `pnpm job <name>` | Runs one scheduled job now; `pnpm job nightly` runs them all in order ([how to add one](apps/api/README.md#adding-a-scheduled-job)). Refused unless `JUDOKISA_ENV` is `local` |
| `pnpm results:import <competition> <folder>` | Imports a folder of JudoShiai's result files for one competition (ID or slug) and prints counts and warning codes. Publishes only with `--accept-warnings` when there are warnings. Put the files in `local-imports/`, which git ignores, or outside the repository. Local only |
| `pnpm app-key make <label> <last day>` | Makes a key for one tester of the API pilot and shows it once, e.g. `pnpm app-key make tester-1 2027-01-31`. `pnpm app-key list` lists the keys and `pnpm app-key revoke <key ID>` revokes one. Works on the database of `DATABASE_URL`; for staging, see [infra/README.md](infra/README.md#keys-for-the-apis-testers). Refused in CI |
| `pnpm first-administrator` | Makes the first Administrator of an environment (`BR-ADM-012`). Asks for the sign-in email of an existing active account and doesn't show it; don't give it on the command line. Refused while there is an active Administrator. Works on the database of `DATABASE_URL` ([operations.md §11](specs/operations.md#11-access-to-production)) |
| `node packages/results/bin/check-files.ts <address>` | Checks the reader against the JudoShiai files of a real competition, in memory, and prints only counts (`BR-RES-033`). Refused in CI |
| `pnpm sql-lint` | SQL subset lint for migrations (ADR-0003); part of `pnpm check` |
| `pnpm test` | Unit tests; no database needed |
| `pnpm test:integration` | Tests against the local stack's PostgreSQL, each in a throw-away database (run `pnpm bootstrap` first) |
| `pnpm test:e2e` | Browser tests of the public pages against the running local stack (run `pnpm dev` first); add a new public page to `tools/e2e/routes.mjs` ([README](tools/e2e/README.md)) |
| `pnpm perf <staging\|local\|address>` | Measures the public pages and API reads on a simulated phone, and flags what is worse than recorded ([README](tools/perf/README.md)) |

### Targeted search

From the repository root, run `node tools/dev/search.mjs TERM [PATH ...]` for literal, case-sensitive matches in tracked text files, including local edits. For example, `node tools/dev/search.mjs --limit 10 x-permission specs/api` shows up to ten matching lines. Put options before the term and use `--` before terms starting with a dash.

By default the first 40 matches get previews of up to 180 characters each plus ellipses. The search skips the legacy `specs/design/Judokisa*.html` bundles and generated `packages/api-client/src/schema.ts` even within an explicit scope. The footer counts skipped and limited lines. Use `--all` to include those files and `--limit N` to see more. Read the source at the indicated line for full context.

Run `node tools/dev/search.mjs --measure HEAD` (or any commit) for fixed queries against that revision. Each row counts matching lines and UTF-8 bytes in full `path:line:text` output, after file exclusions, and in the default preview including its footer. Excluded and limited counts are separate. These measure search output, not billed tokens.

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
