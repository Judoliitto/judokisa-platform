# @judokisa/web

The web frontend: React Router v8 in framework mode with React 19, rendered on the
server and taken over in the browser (ADR-0007).

| Command (in this folder, or `pnpm --filter @judokisa/web <command>`) | What it does |
|---|---|
| `pnpm dev` | Dev server with hot reload at http://localhost:5173; proxies `/api/` to the local API. The Node inspector, for breakpoints in server code, listens on port 9229 (`JUDOKISA_INSPECT_PORT`) |
| `pnpm dev:debug` | The same, with the inspector always on port 9229 |
| `pnpm build` | Production build into `build/` |
| `pnpm start` | Serves the build as a plain Node server. `API_ORIGIN` is required. `PORT` defaults to 3000, the local API's port, so set another one: `PORT=4000 API_ORIGIN=http://localhost:3000 pnpm start` |
| `pnpm test` | Builds, then runs the tests (Node's built-in runner) |

Environment:

| Variable | Default | Used for |
|---|---|---|
| `API_ORIGIN` | `http://localhost:3000` in the dev server; none in a built server, which refuses to start without it | Where the dev server proxies `/api/`, and where server-side code calls the API |
| `WEB_PORT` | `5173` | Dev server port |
| `JUDOKISA_ENV` | `local` in the dev server; `production` in a built server | `local`, `preview`, `staging` or `production`. Decides which development features may run. In `preview` and `staging` every page says that this is a test site and asks search engines not to index it |
| `JUDOKISA_DEV_UI_CATALOGUE` | `on` locally and in preview, else `off` | The component catalogue at `/_dev/ui`. Set to `on` in staging or production, the server refuses to start (BR-UI-010) |
| `JUDOKISA_MOCK_SIGN_IN` | `on` locally, else `off` | Mock sign-in and every page behind it. Staging has it `on` until slice 0c. Set to `on` in preview or production, the server refuses to start (BR-DEV-005) |

- **On Lambda:** `src/lambda.ts` starts the same build behind API Gateway
  ([ADR-0007](../../specs/adr/0007-language-and-frontend.md)). `bundle/lambda-package.ts` makes the
  function's files from `build/`, and `pnpm infra:package` tests them in AWS's container image. The
  static files in `build/client` aren't in the package.
- **Errors:** outside the local stack `src/entry.server.tsx` logs only an error's kind and place.
- **Languages:** Finnish at `/`, English under `/en` (ADR-0007, slice-0 results). Texts live
  in `src/i18n/messages/`, four files for each language: `fi.json` for what any page can show,
  and `fi.manage.json`, `fi.admin.json` and `fi.devUi.json` for management, administration and
  the component catalogue (the same for `en`). `pnpm translations` checks them. A page loads only
  its language and the groups that its address needs (`src/i18n/text-groups.ts`), so a text that
  a component shows elsewhere goes to `fi.json`; `pnpm test` fails if a page would miss one.
- **Scripts:** a page loads the code it uses. What most pages share is one file, and dialogs and
  the account menu come when they are needed (`vite.config.ts`, `packages/ui/src/lazy-part.ts`). On
  the way to another page all its files are asked for at once (`src/components/use-page-scripts.ts`).
  A file in `packages/ui` must do nothing when it is only imported: its `package.json` says so,
  and without that every page would get every component. `pnpm perf` shows the sizes
  ([tools/perf](../../tools/perf/README.md)).
- **API:** use `serverApi` (`src/lib/api.server.ts`) in loaders and actions, `browserApi`
  (`src/lib/api.ts`) in browser code. Both are the typed client from `@judokisa/api-client`,
  generated from `specs/api/openapi.yaml`.
- **UI:** tokens and components come only from `@judokisa/ui` (`specs/design-system.md`);
  `src/app.css` imports its styles and has none of its own. Lint refuses colour literals,
  arbitrary values, styling inline styles and raw `button`/`input`/`select`/`textarea`/`dialog`.
  The component catalogue is at http://localhost:5173/_dev/ui.
