# @judokisa/web

The web frontend: React Router v8 in framework mode with React 19, rendered on the
server and taken over in the browser (ADR-0007).

| Command (in this folder, or `pnpm --filter @judokisa/web <command>`) | What it does |
|---|---|
| `pnpm dev` | Dev server with hot reload at http://localhost:5173; proxies `/api` to the local API |
| `pnpm dev:debug` | The same with the Node inspector on port 9229, for breakpoints in server code |
| `pnpm build` | Production build into `build/` |
| `pnpm start` | Serves the build as a plain Node server (`PORT`, default 3000) |

Environment:

| Variable | Default | Used for |
|---|---|---|
| `API_ORIGIN` | `http://localhost:3000` | Where the dev server proxies `/api`, and where server-side code calls the API |
| `WEB_PORT` | `5173` | Dev server port |

- **Languages:** Finnish at `/`, English under `/en` (ADR-0007, slice-0 results). Texts live
  in `src/i18n/messages/fi.json` and `en.json`; `pnpm translations` checks them.
- **API:** use `serverApi` (`src/lib/api.server.ts`) in loaders and actions, `browserApi`
  (`src/lib/api.ts`) in browser code. Both are the typed client from `@judokisa/api-client`,
  generated from `specs/api/openapi.yaml`.
- **UI:** tokens and components come from `packages/ui` (#7); none are built here.
